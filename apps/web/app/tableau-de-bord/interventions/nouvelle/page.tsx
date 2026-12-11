import Link from "next/link";
import { redirect } from "next/navigation";
import { creerIntervention } from "@/app/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { api, profil, type Ligne } from "@/lib/portail";

async function choices(collection: "clients" | "equipements" | "techniciens") {
  const rows: Ligne[] = [];
  for (let offset = 0; ; offset += 100) {
    const response = await api("/" + collection + "?limit=100&offset=" + offset).catch(() => null);
    if (response?.status === 401) redirect("/?session=expiree");
    if (!response?.ok) return null;
    const page: Ligne[] = await response.json();
    rows.push(...page);
    if (page.length < 100) return rows;
  }
}

export default async function NouvelleIntervention({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  const compte = await profil();
  if (compte.role !== "ADMINISTRATEUR") redirect("/tableau-de-bord");
  const [clients, equipements, techniciens, { erreur }] = await Promise.all([
    choices("clients"), choices("equipements"), choices("techniciens"), searchParams,
  ]);
  const noms = new Map(clients?.map(client => [client.id, client.nom]));
  const actifs = techniciens?.filter(technicien => technicien.actif);
  const message = erreur === "saisie" ? "Vérifiez les champs de l’intervention."
    : erreur === "rattachement" ? "L’équipement ou le technicien sélectionné est indisponible."
    : erreur === "service" ? "Le service est momentanément indisponible." : null;

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-6 py-10">
      <Link href="/tableau-de-bord?section=interventions" className={buttonVariants({ variant: "outline" })}>Retour aux interventions</Link>
      <h1 className="text-3xl font-semibold">Nouvelle intervention</h1>
      {message && <p role="alert" className="rounded-lg bg-amber-50 p-4 text-amber-900">{message}</p>}
      {!clients || !equipements || !techniciens ? <p role="alert">Impossible de charger les choix du formulaire.</p>
        : !equipements.length ? <p>Aucun équipement disponible dans cette entreprise.</p>
        : <form action={creerIntervention} className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
          <label className="field">Titre<input name="titre" required maxLength={200} /></label>
          <label className="field">Équipement et client
            <select name="equipementId" defaultValue="" required>
              <option value="" disabled>Choisir un équipement</option>
              {equipements.map(item => <option key={item.id} value={item.id}>{item.nom} · {noms.get(String(item.clientId)) ?? "Client"}</option>)}
            </select>
          </label>
          <label className="field">Type
            <select name="type" defaultValue="CORRECTIVE">
              <option value="CORRECTIVE">Corrective</option>
              <option value="PREVENTIVE">Préventive</option>
            </select>
          </label>
          <label className="field">Technicien
            <select name="technicienId" defaultValue="">
              <option value="">Sans affectation</option>
              {actifs?.map(item => <option key={item.id} value={item.id}>{item.prenom} {item.nom} · {item.email}</option>)}
            </select>
          </label>
          <label className="field">Description<textarea name="description" rows={4} maxLength={10000} /></label>
          <Button>Créer l’intervention</Button>
        </form>}
    </main>
  );
}
