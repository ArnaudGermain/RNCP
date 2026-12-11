"use client";
import {useState, useTransition} from "react";
import {shift} from "../planning/temps";
import {sauvegarder} from "./action";
import type {Regles,Absence} from "./regles";

const jours=["Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi","Dimanche"];
const bouton="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100";
const champ="rounded-lg border border-slate-300 bg-white p-2 text-sm";
const panneau="space-y-4 rounded-2xl border border-slate-200 bg-white p-5";

export default function Editeur({initial,nom,today}:{initial:Regles;nom:string;today:string}) {
  const [version,setVersion]=useState(initial.version);
  const [limite,setLimite]=useState(!!initial.semaine.length);
  const [semaine,setSemaine]=useState(initial.semaine.length ? initial.semaine :
    jours.map((_,i)=>i<5 ? [["09:00","17:00"]] : []));
  const [absences,setAbsences]=useState(initial.absences);
  const [message,setMessage]=useState("");
  const [pending,run]=useTransition();
  function modifier(i:number, plages:string[][]) {
    setSemaine(semaine.map((s,j)=>j===i?plages:s));
  }
  function modifierAbsence(i:number, patch:Partial<Absence>) {
    setAbsences(absences.map((a,j)=>j===i?{...a,...patch}:a));
  }
  return <form onChange={()=>setMessage("")} onSubmit={e=>{
    e.preventDefault();
    run(async()=>{
      const result=await sauvegarder({technicienId:initial.technicienId,version,semaine:limite?semaine:[],absences});
      if (typeof result==="string") return setMessage(result);
      setVersion(result.version); setAbsences(result.absences); setMessage("Modifications enregistrées.");
    });
  }}>
    <fieldset disabled={pending} className="min-w-0 space-y-5">
      <section className={panneau}>
        <h2 className="text-xl font-semibold">{nom} · Semaine type</h2>
        <label className="flex items-center gap-2 font-medium"><input type="checkbox" className="accent-teal-700"
          checked={limite} onChange={e=>setLimite(e.target.checked)}/>Limiter les interventions aux horaires indiqués</label>
        <p className="text-sm text-slate-600">{limite?"Heure de Paris. Laissez les jours de repos vides. Pour une pause, créez deux plages distinctes.":"Sans restriction hebdomadaire. Les congés et absences restent pris en compte."}</p>
        {limite && semaine.map((plages,i)=><div key={i} className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
          <span className="w-24 font-medium">{jours[i]}</span>
          {!plages.length && <span className="text-sm text-slate-500">Repos</span>}
          {plages.map((p,j)=><div key={j} className="flex flex-wrap items-center gap-2">
            {p.map((h,k)=><input key={k} required className={champ} type="time" value={h}
              aria-label={jours[i]+" "+(k?"fin":"début")+" "+(j+1)}
              onChange={e=>modifier(i,plages.map((q,n)=>n===j?q.map((v,m)=>m===k?e.target.value:v):q))}/>)}
            <button type="button" className="text-sm text-red-800" aria-label={"Retirer la plage "+(j+1)+" du "+jours[i]}
              onClick={()=>{modifier(i,plages.filter((_,n)=>n!==j));setMessage("");}}>Retirer</button>
          </div>)}
          <button type="button" className={bouton+" ml-auto"} onClick={()=>{
            modifier(i,[...plages,plages.length?["",""]:["09:00","17:00"]]);setMessage("");
          }}>+ Plage</button>
        </div>)}
      </section>
      <section className={panneau}>
        <h2 className="text-xl font-semibold">Congés et absences</h2>
        <p className="text-sm text-slate-600">Indiquez le début et l’heure de reprise à Paris. Pour un jour entier, choisissez minuit jusqu’au lendemain à minuit.</p>
        {!absences.length && <p className="text-sm">Aucune période enregistrée.</p>}
        {absences.map((a,i)=><div key={i} className="flex flex-wrap items-end gap-3 border-t border-slate-100 pt-3">
          <label className="field">Type<select value={a.type} onChange={e=>modifierAbsence(i,{type:e.target.value})}>
            <option value="CONGE">Congé</option><option value="ABSENCE">Absence</option>
          </select></label>
          {(["debut","fin"] as const).map(k=><label key={k} className="field">{k==="debut"?"Début":"Reprise"}
            <input required type="datetime-local" value={a[k]} onChange={e=>modifierAbsence(i,{[k]:e.target.value})}/>
          </label>)}
          <button type="button" className={bouton+" text-red-800"} onClick={()=>{setAbsences(absences.filter((_,j)=>i!==j));setMessage("");}}>Supprimer</button>
        </div>)}
        <button type="button" className={bouton} onClick={()=>{
          setAbsences([...absences,{type:"CONGE",debut:today+"T00:00",fin:shift(today,1)+"T00:00"}]);setMessage("");
        }}>+ Ajouter une période</button>
      </section>
      <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 bg-slate-50 py-4">
        <p role="status" className="text-sm font-medium">{message}</p>
        <button className="rounded-lg bg-teal-800 px-5 py-3 text-sm font-semibold text-white">{pending?"Enregistrement…":"Enregistrer pour "+nom}</button>
      </div>
    </fieldset>
  </form>;
}
