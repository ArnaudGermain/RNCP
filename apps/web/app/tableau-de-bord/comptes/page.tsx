import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { api, profil, type Ligne } from "@/lib/portail";
import { uuid } from "../gestion/fiches";
import FormulaireCompte from "./formulaire";

async function charger(path: string): Promise<Ligne[]> {
  const result = await api(path);
  if (result.status === 401) redirect("/?session=expiree");
  if (!result.ok) throw new Error("Impossible de charger les fiches.");
  return result.json();
}

async function fiches(section: "clients" | "techniciens") {
  const rows: Ligne[] = [];
  for (;;) {
    const batch = await charger("/" + section + "?limit=100&offset=" + rows.length);
    rows.push(...batch);
    if (batch.length < 100) break;
  }
  return rows.map(row => ({
    id: row.id,
    label: [row.prenom, row.nom, row.email || row.id.slice(0,8)].filter(Boolean).join(" "),
    inactif: row.actif === false,
  })).sort((a,b) => a.label.localeCompare(b.label, "fr"));
}

export default async function Comptes({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const admin = await profil();
  if (admin.role !== "ADMINISTRATEUR") redirect("/tableau-de-bord");
  const { id } = await searchParams;
  if (id && (!uuid.test(id) || admin.id === id)) notFound();
  const [clients, techniciens, comptes] = await Promise.all([
    fiches("clients"), fiches("techniciens"), id ? charger("/utilisateurs") : [],
  ]);
  const compte = comptes.find(row => row.id === id);
  if (id && !compte) notFound();
  return <main className="min-h-screen bg-slate-50 px-4 py-10">
    <div className="mx-auto max-w-xl">
      <Link className="text-sm font-medium text-teal-800" href="/tableau-de-bord?section=utilisateurs">← Comptes</Link>
      <section className="mt-5 space-y-6 rounded-2xl border border-slate-200 bg-white p-6">
        <h1 className="text-2xl font-semibold">{id ? "Modifier les accès" : "Créer un compte"}</h1>
        <FormulaireCompte key={id || "nouveau"} compte={compte} clients={clients} techniciens={techniciens}/>
      </section>
    </div>
  </main>;
}
