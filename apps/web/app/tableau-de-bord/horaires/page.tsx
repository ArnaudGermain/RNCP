import Link from "next/link";
import {redirect} from "next/navigation";
import {api,profil} from "@/lib/portail";
import {jour,type Tech} from "../planning/temps";
import Editeur from "./editeur";
import type {Regles} from "./regles";

export default async function Horaires({searchParams}:{searchParams:Promise<{id?:string}>}) {
  if ((await profil()).role!=="ADMINISTRATEUR") redirect("/tableau-de-bord");
  const {id}=await searchParams;
  const equipe:Tech[]=[];
  for (;;) {
    const r=await api("/techniciens?limit=100&offset="+equipe.length);
    if (!r.ok) throw new Error("Équipe indisponible");
    const batch:Tech[]=await r.json();
    equipe.push(...batch);
    if (batch.length<100) break;
  }
  equipe.sort((a,b)=>a.nom.localeCompare(b.nom,"fr"));
  const tech=equipe.find(t=>t.id===id) || equipe[0];
  const response=await api("/disponibilites");
  if (!response.ok) throw new Error("Horaires indisponibles");
  const regles:Regles[]=await response.json();
  return <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900">
    <div className="mx-auto max-w-5xl space-y-5">
      <Link href="/tableau-de-bord/planning" className="text-sm font-semibold text-teal-800">← Planning</Link>
      <h1 className="pt-3 text-3xl font-semibold tracking-tight">Horaires et absences</h1>
      {!tech ? <p>Aucun technicien enregistré.</p> : <>
        <form className="flex flex-wrap items-end gap-3">
          <label className="field grow">Technicien<select key={tech.id} name="id" defaultValue={tech.id}>
            {equipe.map(t=><option key={t.id} value={t.id}>{t.prenom} {t.nom}{!t.actif && " · Inactif"}</option>)}
          </select></label>
          <button className="rounded-lg border bg-white px-4 py-2">Afficher</button>
        </form>
        <Editeur key={tech.id} nom={tech.prenom+" "+tech.nom} today={jour(new Date().toISOString())}
          initial={regles.find(r=>r.technicienId===tech.id) || {technicienId:tech.id,version:0,semaine:[],absences:[]}}/>
      </>}
    </div>
  </main>;
}
