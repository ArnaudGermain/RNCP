import { randomUUID } from "expo-crypto";
import * as DocumentPicker from "expo-document-picker";
import { fetch } from "expo/fetch";
import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import type { SQLiteDatabase } from "expo-sqlite";
import { ApiError, apiUrl, scopeOf, write, type Session } from "./missions";

const maxBytes = 10 * 1024 * 1024;
type Entry = { id: string; intervention: string; nom: string };

function location(id: string) {
  return new File(new Directory(Paths.document, "maintenance-uploads"), id);
}

export async function collect(db: SQLiteDatabase, scope: string, intervention: string, camera: boolean) {
  let asset: { uri: string; name: string };
  if (camera) {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new Error("Autorisez l’accès à l’appareil photo dans les réglages.");
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.65, allowsEditing: false });
    if (result.canceled) return false;
    asset = { uri: result.assets[0].uri, name: result.assets[0].fileName ?? "Photo.jpg" };
  } else {
    const result = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "image/jpeg", "image/png", "image/webp"], copyToCacheDirectory: true,
    });
    if (result.canceled) return false;
    asset = { uri: result.assets[0].uri, name: result.assets[0].name };
  }

  const source = new File(asset.uri);
  if (!source.size || source.size > maxBytes) throw new Error("Choisissez un fichier non vide de 10 Mio maximum.");
  const id = randomUUID();
  const target = location(id);
  target.parentDirectory.create({ idempotent: true, intermediates: true });
  source.copy(target);
  const name = asset.name.replace(/[\x00-\x1f\x7f/\\]/g, "_").trim().slice(0, 100) || "Pièce jointe";
  try {
    await write(db, () => db.runAsync(
      "INSERT INTO uploads (scope,id,intervention,nom) VALUES (?,?,?,?)", scope, id, intervention, name,
    ));
  } catch (error) {
    if (target.exists) target.delete();
    throw error;
  }
  return true;
}

export function pendingUploads(db: SQLiteDatabase, scope: string) {
  return db.getAllAsync<Entry>("SELECT id, intervention, nom FROM uploads WHERE scope=? ORDER BY rowid", scope);
}

export async function syncUploads(db: SQLiteDatabase, session: Session, signal: AbortSignal) {
  const scope = scopeOf(session);
  const queue = await pendingUploads(db, scope);
  let blocked = 0;
  for (const item of queue) {
    if (signal.aborted) break;
    const file = location(item.id);
    if (!file.exists) { blocked++; continue; }

    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(cancel, 30000);
    try {
      const endpoint = apiUrl?.replace(/\/$/, "") + "/interventions/" + encodeURIComponent(item.intervention)
        + "/pieces-jointes/" + encodeURIComponent(item.id);
      const response = await fetch(endpoint, {
        method: "PUT", signal: controller.signal, body: file,
        headers: {
          Authorization: "Bearer " + session.token,
          "Content-Type": "application/octet-stream", "X-Filename": encodeURIComponent(item.nom),
        },
      });
      if ([400, 403, 404, 409, 413, 415].includes(response.status)) { blocked++; continue; }
      if (!response.ok) throw new ApiError(response.status);
      await write(db, () => db.runAsync("DELETE FROM uploads WHERE scope=? AND id=?", scope, item.id));
      try {
        if (file.exists) file.delete();
      } catch {
        // The API already confirmed receipt.
      }
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
    }
  }
  return blocked;
}
