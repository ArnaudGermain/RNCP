"use client";

import { indisponible, type Regles } from "../horaires/regles";
import Link from "next/link";
import { useState } from "react";
import { enregistrer } from "./action";
import { heure, instant, jour, shift, type Mission, type Tech } from "./temps";

const messages: Record<string,string> = {
  ok:"Intervention planifiée.", retire:"Créneau libéré. L’affectation est conservée.",
  conflit:"Technicien indisponible. Vérifiez les horaires, les absences et les missions.",
  invalide:"Vérifiez la date, les heures et le technicien.",
  erreur:"Enregistrement impossible. Vérifiez la mission et la disponibilité du technicien.",
};
const outline = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50";
const nom = (t:Tech) => t.prenom+" "+t.nom;
const label = (d:string, options:Intl.DateTimeFormatOptions) =>
  new Date(d+"T12:00Z").toLocaleDateString("fr-FR",{...options,timeZone:"Europe/Paris"});

type Props = {regles:Regles[]; missions:Mission[]; equipe:Tech[]; today:string; id?:string; date?:string; etat?:string};
export default function Calendrier({regles,missions,equipe,today,id,date,etat}:Props) {
  const choix = missions.filter(m=>["A_PLANIFIER","PLANIFIEE"].includes(m.statut));
  const initial = choix.find(m=>m.id===id) ?? choix.find(m=>!m.planifieePour) ?? choix[0];
  const [mission,setMission] = useState<Mission|undefined>(initial);
  const [day,setDay] = useState(date || (id && initial?.planifieePour ? jour(initial.planifieePour) : today));
  const [start,setStart] = useState(initial?.planifieePour ? heure(initial.planifieePour) : "09:00");
  const [end,setEnd] = useState(initial?.finPrevue ? heure(initial.finPrevue) : "10:00");
  const [tech,setTech] = useState(initial?.technicienId || "");
  const [notice,show] = useState(etat);
  const lundi = shift(day,-((new Date(day+"T12:00Z").getUTCDay()+6)%7));
  const days = Array.from({length:7},(_,i)=>shift(lundi,i));
  const debut = instant(day,start), fin = instant(day,end);
  const valid = debut && fin && debut < fin;
  const events = missions.filter(m=>m.planifieePour && m.finPrevue)
    .sort((a,b)=>a.planifieePour!.localeCompare(b.planifieePour!));
  const raison = (t:Tech) => indisponible(regles.find(r=>r.technicienId===t.id),day,start,end);
  const libres = equipe.filter(t=>t.actif && valid && !raison(t) && !events.some(m=>m.id!==mission?.id &&
    m.technicienId===t.id && m.planifieePour! < fin! && m.finPrevue! > debut!));
  function choisir(m:Mission) {
    setMission(m); setTech(m.technicienId || ""); show(undefined);
    if (m.planifieePour && m.finPrevue) {
      setDay(jour(m.planifieePour)); setStart(heure(m.planifieePour)); setEnd(heure(m.finPrevue));
    }
  }
  function aller(d:string) {
    if (instant(d,"12:00")) {setDay(d);show(undefined);}
  }
  return <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900">
    <div className="mx-auto max-w-7xl space-y-5">
      <Link className="text-sm font-medium text-teal-800" href="/tableau-de-bord?section=interventions">← Interventions</Link>
      <header className="flex flex-wrap items-center justify-between gap-3 pt-3">
        <div><h1 className="text-3xl font-semibold tracking-tight">Planning des interventions</h1>
          <p className="mt-1 text-sm text-slate-600">Heure de Paris · {choix.filter(m=>!m.planifieePour).length} à planifier</p></div>
        <Link href="/tableau-de-bord/interventions/nouvelle" className={outline}>+ Nouvelle intervention</Link>
      </header>
      {notice && typeof messages[notice]==="string" && <p role="status" className="rounded-xl bg-slate-200 p-4">{messages[notice]}</p>}
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{label(lundi,{day:"numeric",month:"long"})} – {label(days[6],{day:"numeric",month:"long",year:"numeric"})}</h2>
          <div className="flex gap-2">
            <button className={outline} aria-label="Semaine précédente" onClick={()=>aller(shift(day,-7))}>←</button>
            <button className={outline} onClick={()=>aller(today)}>Aujourd’hui</button>
            <button className={outline} aria-label="Semaine suivante" onClick={()=>aller(shift(day,7))}>→</button>
          </div>
        </div>
        <div className="grid gap-2 lg:grid-cols-7">
          {days.map(d=>{
            const items = events.filter(m=>jour(m.planifieePour!)<=d && jour(new Date(Date.parse(m.finPrevue!)-1).toISOString())>=d);
            return <div key={d} className={"min-w-0 rounded-xl p-2 lg:min-h-40 "+(day===d?"bg-teal-50 ring-1 ring-teal-600":"bg-slate-50")}>
              <button className={"w-full rounded-lg p-2 text-left text-sm font-semibold capitalize "+(day===d?"bg-teal-800 text-white":"hover:bg-slate-200")} aria-pressed={day===d} onClick={()=>aller(d)}>
                {label(d,{weekday:"short",day:"numeric"})}{d===today?" •":""}</button>
              {!items.length && <p className="p-2 text-xs text-slate-500">Aucune mission</p>}
              {items.map(m=><button key={m.id} disabled={m.statut==="EN_COURS"} onClick={()=>choisir(m)}
                className="mt-2 block w-full rounded-lg border-l-4 border-teal-600 bg-white p-2 text-left text-xs wrap-anywhere shadow-sm hover:bg-teal-100">
                <b className="text-teal-800">{heure(m.planifieePour!)} – {heure(m.finPrevue!)}</b>
                <span className="my-1 block font-semibold">{m.titre}</span>
                {equipe.filter(t=>t.id===m.technicienId).map(nom).join("") || "Sans affectation"}
                {m.statut==="EN_COURS" && " · En cours"}</button>)}
            </div>;
          })}
        </div>
      </section>
      <form action={enregistrer} onChange={()=>show(undefined)} className="grid gap-6 rounded-2xl border border-slate-200 bg-white p-5 md:grid-cols-2">
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Créneau d’intervention</h2>
          <label className="field">Intervention
            <select required name="id" value={mission?.id || ""} onChange={e=>choisir(choix.find(m=>m.id===e.target.value)!)}>
              {!choix.length && <option value="">Aucune intervention à programmer</option>}
              {choix.map(m=><option key={m.id} value={m.id}>{m.titre} · {m.planifieePour ? localDate(m.planifieePour) : "À planifier"}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap gap-3">
            <label className="field grow">Date<input name="date" required type="date" min="2000-01-01" max="2099-12-31" value={day} onChange={e=>aller(e.target.value)}/></label>
            <label className="field grow">Début<input name="debut" required type="time" value={start} onChange={e=>setStart(e.target.value)}/></label>
            <label className="field grow">Fin<input name="fin" required type="time" value={end} onChange={e=>setEnd(e.target.value)}/></label>
          </div>
          {!valid && <p role="alert" className="text-sm text-red-700">Choisissez des heures valides le même jour, avec une fin après le début. Les heures ambiguës du changement d’heure sont exclues.</p>}
        </section>
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Disponibilités · {libres.length} libres</h2>
          <p className="text-sm text-slate-600">Horaires, absences et autres interventions du créneau. <Link className="text-teal-800 underline" href="/tableau-de-bord/horaires">Gérer les horaires et absences</Link></p>
          {equipe.filter(t=>t.actif).map(t=>{
            const libre = libres.includes(t);
            return <label key={t.id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm">
              <input type="radio" name="technicienId" value={t.id} disabled={!libre} checked={tech===t.id && libre} onChange={()=>setTech(t.id)} className="accent-teal-700"/>
              {nom(t)}<span className={"ml-auto font-medium "+(libre?"text-teal-800":"text-amber-800")}>{!valid?"—":libre?"Disponible":raison(t)||"Occupé"}</span>
            </label>;
          })}
          {!equipe.some(t=>t.actif) && <p>Aucun technicien actif.</p>}
          <div className="flex flex-wrap gap-2">
            <button disabled={!mission || !libres.some(t=>t.id===tech)} className="rounded-lg bg-teal-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Enregistrer le créneau</button>
            {mission?.planifieePour && <button formNoValidate name="operation" value="retirer" className={outline}>Libérer le créneau</button>}
          </div>
        </section>
      </form>
    </div>
  </main>;
}
function localDate(iso:string) { return jour(iso).split("-").reverse().join("/")+" "+heure(iso); }
