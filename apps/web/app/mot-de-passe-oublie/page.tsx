import Link from "next/link";
import { Button } from "@/components/ui/button";
import { demanderReinitialisation } from "../actions";

export default async function MotDePasseOublie({searchParams}:{searchParams:Promise<{envoye?:string;erreur?:string}>}) {
  const {envoye,erreur}=await searchParams;
  return <main className="mx-auto max-w-lg px-6 py-16">
    <Link href="/" className="text-sm font-medium text-teal-800 underline">← Connexion</Link>
    <h1 className="mt-8 text-3xl font-semibold">Réinitialiser le mot de passe</h1>
    {envoye ? <p role="status" className="mt-5 rounded-lg bg-teal-50 p-4">Si un compte correspond à ces informations, un lien de réinitialisation va être envoyé par e-mail.</p> :
      <form action={demanderReinitialisation} className="mt-6 space-y-5">
        <p>Indique l’identifiant de ton entreprise et l’adresse e-mail du compte.</p>
        <label className="field">Identifiant d’entreprise<input name="entrepriseId" required maxLength={36}/></label>
        <label className="field">Adresse e-mail<input name="email" type="email" required maxLength={254} autoComplete="email"/></label>
        {erreur && <p role="alert">Impossible d’envoyer la demande. Vérifie les informations ou réessaie plus tard.</p>}
        <Button className="w-full">Envoyer le lien</Button>
      </form>}
  </main>;
}
