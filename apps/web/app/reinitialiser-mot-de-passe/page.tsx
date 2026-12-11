import Link from "next/link";
import { Button } from "@/components/ui/button";
import { reinitialiserMotDePasse } from "../actions";

export default async function Reinitialiser({searchParams}:{searchParams:Promise<{token?:string;erreur?:string}>}) {
  const {token,erreur}=await searchParams;
  return <main className="mx-auto max-w-lg px-6 py-16">
    <Link href="/" className="text-sm font-medium text-teal-800 underline">← Connexion</Link>
    <h1 className="mt-8 text-3xl font-semibold">Choisir un nouveau mot de passe</h1>
    {!token || erreur==="invalide" ? <p role="alert" className="mt-5 rounded-lg bg-amber-50 p-4">Ce lien est invalide ou expiré. Demande-en un nouveau depuis la page de connexion.</p> :
      <form action={reinitialiserMotDePasse} className="mt-6 space-y-5">
        <input type="hidden" name="token" value={token}/>
        <label className="field">Nouveau mot de passe<input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password"/></label>
        <label className="field">Confirmer le mot de passe<input name="confirmation" type="password" required minLength={12} maxLength={128} autoComplete="new-password"/></label>
        {erreur==="saisie" && <p role="alert">Les mots de passe doivent correspondre et contenir au moins 12 caractères.</p>}
        <Button className="w-full">Enregistrer le mot de passe</Button>
      </form>}
  </main>;
}
