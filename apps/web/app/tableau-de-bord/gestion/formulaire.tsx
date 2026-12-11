"use client";

import {useActionState, useState} from "react";
import Link from "next/link";
import {Button,buttonVariants} from "@/components/ui/button";
import type {Ligne} from "@/lib/portail";
import {champs,retour,type Section} from "./fiches";
import {enregistrerFiche} from "./action";

type Props = {
  section: Section; offset:number; fiche:Ligne; suppression:boolean;
  clients:{id:string;nom:string;email?:string|null}[];
};

export default function Formulaire({section,offset,fiche,suppression,clients}:Props) {
  const [erreur,action,pending] = useActionState(enregistrerFiche,"");
  const [valeurs,setValeurs] = useState(fiche);
  const operation = suppression ? "supprimer" : fiche.id ? "modifier" : "ajouter";
  const manqueClient = !suppression && ["contrats","equipements"].includes(section) && !clients.length;
  return <form action={action} className="space-y-6">
    <input type="hidden" name="section" value={section}/>
    <input type="hidden" name="offset" value={offset}/>
    <input type="hidden" name="operation" value={operation}/>
    <input type="hidden" name="id" value={fiche.id}/>
    {suppression ? <div className="space-y-4 rounded-xl border border-red-200 bg-red-50 p-5">
      <p className="font-semibold text-red-950">{[fiche.prenom,fiche.nom,fiche.intitule,fiche.reference,fiche.email,fiche.numeroSerie].filter(Boolean).join(" · ")}</p>
      <p>La suppression est définitive.{section==="techniciens" && " Les horaires et absences de ce technicien seront aussi supprimés."}</p>
      <label className="flex items-center gap-2 text-sm font-medium"><input required type="checkbox" name="confirmation" value={fiche.id}/>Je confirme la suppression de cette fiche.</label>
    </div> : <>
      {manqueClient && <p>Créez d’abord un client. <Link className="text-teal-800 underline" href="/tableau-de-bord/gestion?section=clients">Ajouter un client</Link></p>}
      <div className="grid gap-5 sm:grid-cols-2">
        {champs[section].map(([cle,label,max,type,facultatif])=>{
          const props = {name:cle,required:!facultatif,value:String(valeurs[cle]??""),
            onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLSelectElement>)=>setValeurs({...valeurs,[cle]:e.target.value})};
          return <label key={cle} className={"field "+(type==="client" || cle==="intitule"?"sm:col-span-2":"")}>
            {label}{facultatif?" (facultatif)":""}
            {type==="client" ? <select {...props}>
              <option value="" disabled>Choisir un client</option>
              {clients.map(c=><option key={c.id} value={c.id}>{c.nom} · {c.email || c.id.slice(0,8)}</option>)}
            </select> : type==="statut" ? <select {...props}><option value="true">Actif</option><option value="false">Inactif</option></select> :
              <input {...props} type={type||"text"} maxLength={max} min={cle==="dateFin"?String(valeurs.dateDebut||""):undefined}/>}
          </label>;
        })}
      </div>
      {["clients","techniciens"].includes(section) && <p className="text-sm text-slate-600">Les identifiants de connexion sont gérés séparément dans les comptes utilisateurs.</p>}
    </>}
    {erreur && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{erreur}</p>}
    <div className="flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-5">
      <Link className={buttonVariants({variant:"outline"})} href={retour(section,offset)}>Annuler</Link>
      <Button disabled={pending||manqueClient} className={suppression?"bg-red-700 hover:bg-red-800":""}>
        {pending?"En cours…":suppression?"Supprimer définitivement":fiche.id?"Enregistrer les modifications":"Créer la fiche"}
      </Button>
    </div>
  </form>;
}
