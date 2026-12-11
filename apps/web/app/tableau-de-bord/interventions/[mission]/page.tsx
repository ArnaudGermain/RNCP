import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { api, profil } from "@/lib/portail";
import { ajouterPiece } from "@/app/actions";

type Piece = { id: string; nom: string; taille: number };

export default async function PiecesPage({ params, searchParams }: {
  params: Promise<{ mission: string }>; searchParams: Promise<{ message?: string }>;
}) {
  const [{ mission }, { message }, compte] = await Promise.all([params, searchParams, profil()]);
  if (!/^[\da-f-]{36}$/i.test(mission)) notFound();
  const response = await api("/interventions/" + mission + "/pieces-jointes");
  if (response.status === 401) redirect("/?session=expiree");
  if ([400, 403, 404].includes(response.status)) notFound();
  const pieces: Piece[] = response.ok ? await response.json() : [];
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-6 py-10">
      <Link href="/tableau-de-bord" className={buttonVariants({ variant: "outline" })}>Retour aux interventions</Link>
      <h1 className="text-3xl font-semibold">Pièces jointes de l’intervention</h1>
      {(message === "preparation" || message === "indisponible") && (
        <div className="space-y-3 rounded-xl bg-teal-50 p-5">
          <p role="status">{message === "preparation" ? "Rapport en préparation. Réessayez dans quelques instants." : "Rapport momentanément indisponible."}</p>
          <a href={"/tableau-de-bord/interventions/" + mission + "/rapport"} className={buttonVariants()}>Réessayer le téléchargement</a>
        </div>
      )}
      {(message === "ajoute" || message === "refus") && <p role="status">{message === "ajoute" ? "Fichier ajouté." : "Envoi impossible. Vérifiez le format et la taille du fichier."}</p>}
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
        {!response.ok ? <p>Les pièces jointes sont momentanément indisponibles.</p>
          : !pieces.length ? <p>Aucun fichier joint à cette intervention.</p>
          : <ul className="divide-y divide-slate-200">{pieces.map(piece => <li key={piece.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span className="break-all">{piece.nom}</span>
            <a className="font-medium text-teal-800 underline" href={mission + "/pieces/" + piece.id}>Télécharger</a>
          </li>)}</ul>}
      </section>
      {compte.role !== "CLIENT" && <form action={ajouterPiece.bind(null, mission)} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <label className="field">Ajouter un fichier
          <input type="file" name="fichier" required accept="image/jpeg,image/png,image/webp,application/pdf" aria-describedby="formats" />
        </label>
        <p id="formats" className="text-sm text-slate-600">JPEG, PNG, WebP ou PDF · 10 Mio maximum</p>
        <Button>Envoyer</Button>
      </form>}
    </main>
  );
}
