"use server";

import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {api, profil} from "@/lib/portail";
import {champs, geree, retour, uuid} from "./fiches";

export async function enregistrerFiche(_:string, form:FormData): Promise<string> {
  if ((await profil()).role !== "ADMINISTRATEUR") redirect("/tableau-de-bord");
  const lire = (cle:string) => String(form.get(cle) ?? "").trim();
  const section = lire("section"), id = lire("id"), operation = lire("operation");
  const offset = Number(lire("offset"));
  if (!geree(section) || !["ajouter","modifier","supprimer"].includes(operation) ||
    (operation === "ajouter" ? !!id : !uuid.test(id)) ||
    !Number.isSafeInteger(offset) || offset < 0 || offset > 2147483600) return "Demande invalide.";
  const suppression = operation === "supprimer";
  if (suppression && lire("confirmation") !== id) return "Confirmez la suppression.";
  const data: Record<string,string|boolean|null> = {};
  if (!suppression) {
    for (const [cle,label,max,type,facultatif] of champs[section]) {
      const valeur = lire(cle);
      if (type === "statut") {
        if (!["true","false"].includes(valeur)) return "Choisissez un statut.";
        data[cle] = valeur === "true";
      } else {
        if ((!valeur && !facultatif) || valeur.length > max || (type === "client" && !uuid.test(valeur)))
          return "Vérifiez le champ « "+label+" ».";
        data[cle] = valeur || null;
      }
    }
    if (data.dateFin && data.dateDebut && data.dateFin < data.dateDebut)
      return "La date de fin doit être égale ou postérieure à la date de début.";
  }
  const result = await api("/"+section+(id?"/"+id:""), suppression ? {method:"DELETE"} : {
    method:id?"PATCH":"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(data),
  }).catch(()=>null);
  if (result?.status === 401) redirect("/?session=expiree");
  if (result?.status === 404) return "Cette fiche est introuvable. Revenez à la liste.";
  if (result?.status === 409) {
    if (suppression) return "Suppression impossible. Cette fiche est encore liée à d’autres données. Vérifiez les comptes, contrats, équipements et interventions associés.";
    return section === "techniciens" ? "Cet e-mail est déjà utilisé par un technicien." :
      "Cette référence est déjà utilisée. Choisissez une autre référence.";
  }
  if (result?.status === 400) return "Vérifiez les champs. Un changement de client peut être bloqué par une intervention existante.";
  if (!result?.ok) return "Enregistrement impossible. Actualisez la liste avant de réessayer.";
  revalidatePath("/tableau-de-bord","layout");
  redirect(retour(section,operation==="modifier"?offset:0)+"&message="+operation);
}
