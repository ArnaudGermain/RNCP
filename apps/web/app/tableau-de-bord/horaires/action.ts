"use server";
import {api,profil} from "@/lib/portail";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import type {Regles} from "./regles";

export async function sauvegarder({technicienId,version,semaine,absences}:Regles) {
  if ((await profil()).role!=="ADMINISTRATEUR") redirect("/tableau-de-bord");
  if (!/^[a-f0-9-]{36}$/i.test(technicienId)) return "Technicien invalide.";
  const result=await api("/disponibilites/"+technicienId,{
    method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({version,semaine,absences})
  }).catch(()=>null);
  if (result?.status===401) redirect("/?session=expiree");
  if (result?.status===409 || result?.status===400) return String((await result.json()).message);
  if (!result?.ok) return "Enregistrement impossible. Réessayez.";
  revalidatePath("/tableau-de-bord/planning");
  revalidatePath("/tableau-de-bord/horaires");
  return (await result.json()) as Regles;
}
