"use server";
import { api, profil } from "@/lib/portail";
import { redirect } from "next/navigation";
import { instant } from "./temps";

export async function enregistrer(form: FormData) {
  if ((await profil()).role !== "ADMINISTRATEUR") redirect("/tableau-de-bord");
  const field = (name: string) => String(form.get(name) || "");
  const id = field("id"), technicienId = field("technicienId"), date = field("date");
  const planifieePour = instant(date, field("debut")), finPrevue = instant(date, field("fin"));
  const retirer = field("operation") === "retirer";
  const path = "/tableau-de-bord/planning?";
  const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  if (!uuid.test(id)) redirect(path + "etat=invalide");
  const target = path + new URLSearchParams({id,date}).toString();
  if (!retirer && (!uuid.test(technicienId) || !planifieePour || !finPrevue || finPrevue <= planifieePour))
    redirect(target + "&etat=invalide");
  const result = await api("/interventions/" + id, {
    method: "PATCH", headers: {"Content-Type":"application/json"},
    body: JSON.stringify(retirer ? {statut:"A_PLANIFIER", planifieePour:null, finPrevue:null}
      : {statut:"PLANIFIEE", technicienId, planifieePour, finPrevue}),
  }).catch(() => null);
  if (result?.status === 401) redirect("/?session=expiree");
  const etat = result?.ok ? (retirer ? "retire" : "ok") : result?.status === 409 ? "conflit" : "erreur";
  redirect(target + "&etat=" + etat);
}
