"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Ligne } from "@/lib/portail";
import { enregistrerCompte } from "./action";

type Fiche = { id: string; label: string; inactif: boolean };
type Props = { compte?: Ligne; clients: Fiche[]; techniciens: Fiche[] };

export default function FormulaireCompte({ compte, clients, techniciens }: Props) {
  const [message, action, pending] = useActionState(enregistrerCompte, "");
  const [email, setEmail] = useState(String(compte?.email ?? ""));
  const [role, setRole] = useState(String(compte?.role ?? "TECHNICIEN"));
  const [fiche, setFiche] = useState(String(compte?.technicienId || compte?.clientId || ""));
  const [actif, setActif] = useState(compte?.actif === true);
  const technicien = role === "TECHNICIEN";
  const options = technicien ? techniciens : clients;
  const administrateur = role === "ADMINISTRATEUR";

  return <form action={action} className="space-y-5">
    <input type="hidden" name="id" value={compte?.id ?? ""}/>
    <label className="field">E-mail de connexion
      <input required type="email" autoComplete="off" maxLength={254} name="email" value={email}
        onChange={event => setEmail(event.target.value)}/>
    </label>
    <label className="field">Rôle
      <select name="role" value={role} onChange={event => {
        setRole(event.target.value);
        setFiche("");
      }}>
        <option value="TECHNICIEN">Technicien</option>
        <option value="CLIENT">Client</option>
        <option value="ADMINISTRATEUR">Administrateur</option>
      </select>
    </label>
    {administrateur ? <p className="rounded-lg bg-amber-50 p-3 text-sm">Ce rôle donne accès à toutes les données et aux comptes de l’entreprise.</p> :
      <label className="field">{technicien ? "Fiche technicien" : "Fiche client"}
        <select name="fiche" required value={fiche} onChange={event => setFiche(event.target.value)}>
          <option disabled value="">Choisir une fiche</option>
          {options.map(row => <option key={row.id} value={row.id} disabled={row.inactif && row.id !== compte?.technicienId}>
            {row.label}{row.inactif ? " · Inactif" : ""}
          </option>)}
        </select>
      </label>}
    {!administrateur && !options.some(row => !row.inactif) &&
      <Link className="block text-sm text-teal-800 underline" href={"/tableau-de-bord?section=" + (technicien ? "techniciens" : "clients")}>Gérer les fiches disponibles</Link>}
    {compte ? <>
      <label className="flex items-center gap-2 font-medium">
        <input type="checkbox" name="actif" checked={actif} onChange={event => setActif(event.target.checked)}/>Compte actif
      </label>
      <p className="text-sm text-slate-600">L’enregistrement ferme les sessions en cours de cet utilisateur.</p>
    </> : <label className="field">Mot de passe initial (12 à 128 caractères)
      <input type="password" autoComplete="new-password" name="password" required minLength={12} maxLength={128}/>
    </label>}
    {message && <p role="alert" className="text-sm text-red-800">{message}</p>}
    <div className="flex items-center justify-end gap-4">
      <Link href="/tableau-de-bord?section=utilisateurs">Annuler</Link>
      <Button disabled={pending || (!administrateur && !fiche)}>{compte ? "Enregistrer" : "Créer le compte"}</Button>
    </div>
  </form>;
}
