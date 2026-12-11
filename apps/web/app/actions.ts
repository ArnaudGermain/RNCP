"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { api, profil, sessionCookie, statuts } from "@/lib/portail";

const dashboard = "/tableau-de-bord";
const json = { "Content-Type": "application/json" };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function connexion(data: FormData) {
  const entrepriseId = String(data.get("entrepriseId") ?? "").trim();
  const email = String(data.get("email") ?? "").trim();
  const password = String(data.get("password") ?? "");
  if (!uuid.test(entrepriseId) || !email || !password) redirect("/?erreur=identifiants");

  const response = await api("/auth/login", {
    method: "POST", headers: json, body: JSON.stringify({ entrepriseId, email, password }),
  }).catch(() => null);
  if (!response?.ok) {
    redirect(response && response.status < 500 ? "/?erreur=identifiants" : "/?erreur=service");
  }
  const { accessToken, expiresIn } = await response.json();
  (await cookies()).set(sessionCookie, accessToken, {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: expiresIn,
    secure: process.env.NODE_ENV === "production",
  });
  redirect(dashboard);
}

export async function deconnexion() {
  (await cookies()).delete(sessionCookie);
  redirect("/");
}

export async function modifierMission(id: string, offset: number, data: FormData) {
  const compte = await profil();
  const statut = String(data.get("statut") ?? "");
  const compteRendu = String(data.get("compteRendu") ?? "").trim();
  const emplacement = dashboard + "?offset=" + offset;
  if (compte.role !== "TECHNICIEN" || !uuid.test(id) || !Object.hasOwn(statuts, statut) || compteRendu.length > 10000) {
    redirect(emplacement + "&message=refus");
  }
  const response = await api("/interventions/" + id, {
    method: "PATCH", headers: json, body: JSON.stringify({ statut, compteRendu: compteRendu || null }),
  }).catch(() => null);
  if (response?.status === 401) redirect("/?session=expiree");
  redirect(emplacement + (response?.ok ? "&message=enregistre" : "&message=refus"));
}

export async function ajouterPiece(mission: string, data: FormData) {
  const account = await profil();
  if (!uuid.test(mission)) redirect(dashboard);
  const target = dashboard + "/interventions/" + mission;
  const file = data.get("fichier");
  if (account.role === "CLIENT" || !(file instanceof File) || !file.size || file.size > 10 * 1024 * 1024) {
    redirect(target + "?message=refus");
  }
  const response = await api("/interventions/" + mission + "/pieces-jointes/" + crypto.randomUUID(), {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream", "X-Filename": encodeURIComponent(file.name) },
    body: file,
  }).catch(() => null);
  if (response?.status === 401) redirect("/?session=expiree");
  redirect(target + (response?.ok ? "?message=ajoute" : "?message=refus"));
}

export async function creerIntervention(data: FormData) {
  const account = await profil();
  if (account.role !== "ADMINISTRATEUR") redirect(dashboard);
  const target = dashboard + "/interventions/nouvelle";
  const titre = String(data.get("titre") ?? "").trim();
  const description = String(data.get("description") ?? "").trim();
  const type = String(data.get("type") ?? "");
  const equipementId = String(data.get("equipementId") ?? "");
  const technicienId = String(data.get("technicienId") ?? "");
  if (!titre || titre.length > 200 || description.length > 10000 ||
      !["PREVENTIVE", "CORRECTIVE"].includes(type) || !uuid.test(equipementId) ||
      (technicienId && !uuid.test(technicienId))) redirect(target + "?erreur=saisie");

  const [equipement, technicien] = await Promise.all([
    api("/equipements/" + equipementId).catch(() => null),
    technicienId ? api("/techniciens/" + technicienId).catch(() => null) : Promise.resolve(null),
  ]);
  if (equipement?.status === 401 || technicien?.status === 401) redirect("/?session=expiree");
  if (!equipement || equipement.status >= 500 || (technicienId && (!technicien || technicien.status >= 500))) {
    redirect(target + "?erreur=service");
  }
  if (!equipement.ok || (technicienId && (!technicien?.ok || !(await technicien.json()).actif))) {
    redirect(target + "?erreur=rattachement");
  }
  const { clientId } = await equipement.json();
  const response = await api("/interventions", {
    method: "POST", headers: json,
    body: JSON.stringify({ titre, description: description || null, type, equipementId, clientId, technicienId: technicienId || null }),
  }).catch(() => null);

  if (response?.status === 401) redirect("/?session=expiree");
  if (!response || response.status >= 500) redirect(target + "?erreur=service");
  if (!response.ok) redirect(target + "?erreur=rattachement");
  redirect(dashboard + "?section=interventions&message=creee");
}


export async function demanderReinitialisation(data: FormData) {
  const entrepriseId = String(data.get("entrepriseId") ?? "").trim();
  const email = String(data.get("email") ?? "").trim();
  if (!uuid.test(entrepriseId) || !email || email.length > 254) redirect("/mot-de-passe-oublie?erreur=saisie");
  const response = await api("/auth/password-reset", {
    method: "POST", headers: json, body: JSON.stringify({ entrepriseId, email }),
  }).catch(() => null);
  if (!response?.ok) redirect("/mot-de-passe-oublie?erreur=service");
  redirect("/mot-de-passe-oublie?envoye=oui");
}

export async function reinitialiserMotDePasse(data: FormData) {
  const token = String(data.get("token") ?? "");
  const password = String(data.get("password") ?? "");
  const confirmation = String(data.get("confirmation") ?? "");
  if (!token || password.length < 12 || password.length > 128 || password !== confirmation) {
    redirect("/reinitialiser-mot-de-passe?token=" + encodeURIComponent(token) + "&erreur=saisie");
  }
  const response = await api("/auth/password-reset/confirm", {
    method: "POST", headers: json, body: JSON.stringify({ token, password }),
  }).catch(() => null);
  if (response?.status === 204) redirect("/?session=reinitialisee");
  redirect("/reinitialiser-mot-de-passe?erreur=invalide");
}
