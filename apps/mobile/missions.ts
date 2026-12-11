import type { SQLiteDatabase } from "expo-sqlite";

export type Session = { token: string; id: string; entrepriseId: string; email: string; expiresAt: number };
export type Mission = {
  id: string;
  titre: string;
  description: string | null;
  statut: string;
  planifieePour: string | null;
  compteRendu: string | null;
};

export const sessionKey = "maintenance.technicien";
export const apiUrl = process.env.EXPO_PUBLIC_API_URL;

export class ApiError extends Error {
  constructor(readonly status: number) { super("API HTTP " + status); }
}

export async function request<T>(path: string, token?: string, method = "GET", data?: object, signal?: AbortSignal): Promise<T> {
  if (!apiUrl) throw new Error("URL de l’API manquante.");
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(cancel, 8000);
  try {
    const response = await fetch(apiUrl.replace(/\/$/, "") + path, {
      method,
      signal: controller.signal,
      headers: { ...(token ? { Authorization: "Bearer " + token } : {}), "Content-Type": "application/json" },
      body: data ? JSON.stringify(data) : undefined,
    });
    if (!response.ok) throw new ApiError(response.status);
    return await response.json() as T;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}

export async function initialize(db: SQLiteDatabase) {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS missions (
      scope TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL,
      PRIMARY KEY (scope, id)
    );
    CREATE TABLE IF NOT EXISTS uploads (
      scope TEXT NOT NULL, id TEXT NOT NULL, intervention TEXT NOT NULL, nom TEXT NOT NULL,
      PRIMARY KEY (scope, id)
    );
    CREATE TABLE IF NOT EXISTS reports (
      revision INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, id TEXT NOT NULL,
      report TEXT NOT NULL, UNIQUE (scope, id)
    );
  `);
}

type Pending = { revision: number; id: string; report: string };
export const scopeOf = (session: Session) => session.entrepriseId + ":" + session.id;

export async function localMissions(db: SQLiteDatabase, scope: string) {
  const rows = await db.getAllAsync<{ payload: string; revision: number | null; report: string | null }>(
    "SELECT m.payload, r.revision, r.report FROM missions m LEFT JOIN reports r ON r.scope=m.scope AND r.id=m.id WHERE m.scope=? ORDER BY m.rowid", scope,
  );
  return rows.map(({ payload, revision, report }) => ({
    ...JSON.parse(payload) as Mission,
    ...(revision !== null ? { compteRendu: report } : {}),
    pending: revision !== null,
  }));
}

const writes = new WeakMap<SQLiteDatabase, Promise<unknown>>();

export function write<T>(db: SQLiteDatabase, action: () => Promise<T>) {
  const operation = (writes.get(db) ?? Promise.resolve()).then(action);
  writes.set(db, operation.catch(() => undefined));
  return operation;
}

export async function saveReport(db: SQLiteDatabase, scope: string, id: string, report: string) {
  // REPLACE allocates a new revision so an older upload cannot clear a newer draft.
  await write(db, () => db.runAsync("INSERT OR REPLACE INTO reports (scope, id, report) VALUES (?, ?, ?)", scope, id, report));
}

export async function synchronize(db: SQLiteDatabase, session: Session, signal: AbortSignal) {
  const scope = scopeOf(session);
  const pending = await db.getAllAsync<Pending>("SELECT revision, id, report FROM reports WHERE scope=? ORDER BY revision", scope);
  let blocked = 0;
  for (const { id, revision, report } of pending) {
    try {
      const updated = await request<Mission>("/interventions/" + encodeURIComponent(id), session.token, "PATCH", {
        compteRendu: report || null,
      }, signal);
      await write(db, () => db.withExclusiveTransactionAsync(async tx => {
        await tx.runAsync("UPDATE missions SET payload=? WHERE scope=? AND id=?", JSON.stringify(updated), scope, id);
        await tx.runAsync("DELETE FROM reports WHERE scope=? AND revision=?", scope, revision);
      }));
    } catch (error) {
      if (!(error instanceof ApiError) || ![400, 403, 404, 409].includes(error.status)) throw error;
      blocked++;
    }
  }

  const missions: Mission[] = [];
  for (let offset = 0; ; offset += 100) {
    const page = await request<Mission[]>("/interventions?limit=100&offset=" + offset, session.token, "GET", undefined, signal);
    missions.push(...page);
    if (page.length < 100) break;
  }
  await write(db, () => db.withExclusiveTransactionAsync(async tx => {
    await tx.runAsync("DELETE FROM missions WHERE scope=?", scope);
    for (const mission of missions) {
      await tx.runAsync("INSERT OR REPLACE INTO missions (scope,id,payload) VALUES (?,?,?)", scope, mission.id, JSON.stringify(mission));
    }
  }));
  const queue = await db.getAllAsync<Pending>("SELECT revision, id, report FROM reports WHERE scope=? ORDER BY revision", scope);
  return { blocked, remaining: queue.length, detached: queue.filter(item => !missions.some(m => m.id === item.id)) };
}
