"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { api, profil } from "@/lib/portail";
import { uuid } from "../gestion/fiches";

export async function enregistrerCompte(_: string, data: FormData): Promise<string> {
  const admin = await profil();
  if (admin.role !== "ADMINISTRATEUR") redirect("/tableau-de-bord");
  const id = String(data.get("id") ?? "");
  const email = String(data.get("email") ?? "").trim();
  const role = String(data.get("role"));
  const fiche = String(data.get("fiche") ?? "");
  const password = String(data.get("password") ?? "");
  if (id && (!uuid.test(id) || admin.id === id)) return "Compte inaccessible.";
  if (!["CLIENT","TECHNICIEN","ADMINISTRATEUR"].includes(role)) return "Rôle invalide.";
  if (role !== "ADMINISTRATEUR" && !uuid.test(fiche)) return "Sélectionnez une fiche.";
  if (!id && (password.length < 12 || password.length > 128)) return "Utilisez entre 12 et 128 caractères.";
  const result = await api(id ? "/utilisateurs/" + id : "/utilisateurs", {
    method: id ? "PUT" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email, role,
      clientId: role === "CLIENT" ? fiche : null,
      technicienId: role === "TECHNICIEN" ? fiche : null,
      ...(id ? { actif: data.has("actif") } : { password }),
    }),
  }).catch(() => null);
  if (result?.status === 401) redirect("/?session=expiree");
  if (result?.status === 409) return "Cette adresse est déjà utilisée dans votre entreprise.";
  if (result?.status === 400) return "Vérifiez l’adresse e-mail, le rôle et la fiche choisie.";
  if (!result?.ok) return "Impossible d’enregistrer le compte. Actualisez la liste.";
  revalidatePath("/tableau-de-bord", "layout");
  redirect("/tableau-de-bord?section=utilisateurs&message=compte");
}
