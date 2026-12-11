import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { sessionCookie } from "@/lib/portail";
import { connexion, demanderReinitialisation } from "./actions";

export default async function Home({ searchParams }: { searchParams: Promise<{ erreur?: string; session?: string }> }) {
  const { erreur, session } = await searchParams;
  if (!session && !erreur && (await cookies()).has(sessionCookie)) redirect("/tableau-de-bord");
  const message = erreur === "identifiants" ? "Identifiant d’entreprise, e-mail ou mot de passe incorrect."
    : erreur === "service" ? "Le service de connexion est momentanément indisponible."
    : session === "expiree" ? "Votre session a expiré. Reconnectez-vous pour continuer."
    : session === "reinitialisee" ? "Mot de passe modifié. Connecte-toi avec ton nouveau mot de passe." : null;

  return (
    <main className="grid min-h-screen lg:grid-cols-[1fr_1fr]">
      <section className="flex items-center bg-[#123440] px-8 py-14 text-white sm:px-16">
        <div className="max-w-xl">
          <div className="mb-14 h-2 w-14 rounded-full bg-teal-300" />
          <h1 className="text-4xl font-semibold tracking-tight sm:text-6xl">Suivi de maintenance</h1>
          <p className="mt-5 max-w-sm text-lg leading-relaxed text-teal-50/80">Retrouvez vos interventions, équipements et contrats dans votre espace entreprise.</p>
        </div>
      </section>
      <section className="flex items-center justify-center px-6 py-14">
        <form action={connexion} className="w-full max-w-sm space-y-5">
          <h2 className="mb-8 text-3xl font-semibold tracking-tight">Connexion</h2>
          {message && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{message}</p>}
          <label className="field">Identifiant d’entreprise<input name="entrepriseId" required maxLength={36} /></label>
          <label className="field">Adresse e-mail<input name="email" type="email" autoComplete="username" required maxLength={254} /></label>
          <label className="field">Mot de passe<input name="password" type="password" autoComplete="current-password" required maxLength={128} /></label>
          <Button className="mt-3 w-full">Se connecter</Button>
          <a className="block text-center text-sm font-medium text-teal-800 underline" href="/mot-de-passe-oublie">Mot de passe oublié ?</a>
        </form>
      </section>
    </main>
  );
}
