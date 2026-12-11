import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export const sessionCookie = "maintenance_session";
export type Role = "ADMINISTRATEUR" | "TECHNICIEN" | "CLIENT";
export type Profil = { id: string; email: string; entrepriseId: string; role: Role };
export type Ressource = "interventions" | "clients" | "equipements" | "contrats" | "techniciens" | "utilisateurs";
export type Ligne = { id: string; [champ: string]: string | boolean | null | undefined };

export const espaces: Record<Role, { titre: string; sections: Ressource[] }> = {
  ADMINISTRATEUR: { titre: "Pilotage de la maintenance", sections: ["interventions", "clients", "equipements", "contrats", "techniciens", "utilisateurs"] },
  TECHNICIEN: { titre: "Mes missions", sections: ["interventions", "equipements", "clients", "techniciens"] },
  CLIENT: { titre: "Mon espace client", sections: ["interventions", "equipements", "contrats", "clients"] },
};

export const statuts = {
  A_PLANIFIER: "À planifier",
  PLANIFIEE: "Planifiée",
  EN_COURS: "En cours",
  TERMINEE: "Terminée",
  ANNULEE: "Annulée",
};

export async function api(path: string, init?: RequestInit) {
  const token = (await cookies()).get(sessionCookie)?.value;
  const headers = new Headers(init?.headers);
  if (token && path !== "/auth/login") headers.set("Authorization", "Bearer " + token);
  return fetch(new URL(path, process.env.API_URL ?? "http://127.0.0.1:3001"), {
    ...init, headers, cache: "no-store",
  });
}

export async function profil(): Promise<Profil> {
  if (!(await cookies()).has(sessionCookie)) redirect("/");
  const response = await api("/auth/me");
  if (response.status === 401) redirect("/?session=expiree");
  if (!response.ok) throw new Error("Impossible de charger le compte.");
  return response.json();
}
