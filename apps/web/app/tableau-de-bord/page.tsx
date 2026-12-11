import { geree, noms } from "./gestion/fiches";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { api, espaces, profil, statuts, type Ligne, type Ressource, type Role } from "@/lib/portail";
import { deconnexion, modifierMission } from "../actions";

const titres: Record<Ressource, string> = {
  interventions: "Interventions", clients: "Clients", equipements: "Équipements",
  contrats: "Contrats", techniciens: "Techniciens", utilisateurs: "Comptes",
};
const roles: Record<Role, string> = { ADMINISTRATEUR: "Administrateur", TECHNICIEN: "Technicien", CLIENT: "Client" };
const colonnes: Record<Ressource, [string, string][]> = {
  interventions: [["titre", "Intervention"], ["type", "Type"], ["statut", "Statut"], ["planifieePour", "Planification"]],
  clients: [["nom", "Nom"], ["email", "E-mail"], ["telephone", "Téléphone"]],
  equipements: [["nom", "Équipement"], ["reference", "Référence"], ["numeroSerie", "N° de série"], ["emplacement", "Emplacement"]],
  contrats: [["intitule", "Contrat"], ["reference", "Référence"], ["dateDebut", "Début"], ["dateFin", "Fin"]],
  techniciens: [["prenom", "Prénom"], ["nom", "Nom"], ["email", "E-mail"], ["actif", "Compte actif"]],
  utilisateurs: [["email", "E-mail"], ["role", "Rôle"], ["actif", "Compte actif"]],
};
const pageSize = 12;
const base = "/tableau-de-bord";

function sectionLien(section: Ressource, offset = 0) {
  return base + "?" + new URLSearchParams({ section, offset: String(offset) });
}

function libelle(cle: string, valeur: Ligne[string]) {
  if (valeur === null || valeur === undefined || valeur === "") return "—";
  if (typeof valeur === "boolean") return valeur ? "Oui" : "Non";
  if (cle === "statut") return statuts[valeur as keyof typeof statuts] ?? valeur;
  if (cle === "role") return roles[valeur as Role] ?? valeur;
  if (cle === "type") return valeur === "PREVENTIVE" ? "Préventive" : "Corrective";
  if (cle === "planifieePour") return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris",
  }).format(new Date(valeur));
  if (cle === "dateDebut" || cle === "dateFin") return valeur.split("-").reverse().join("/");
  return valeur;
}

type Parametres = { section?: string; offset?: string; message?: string };

export default async function Dashboard({ searchParams }: { searchParams: Promise<Parametres> }) {
  const [compte, params] = await Promise.all([profil(), searchParams]);
  const espace = espaces[compte.role];
  const section = espace.sections.find(item => item === params.section) ?? espace.sections[0];
  const numero = Number(params.offset ?? 0);
  const offset = Number.isSafeInteger(numero) && numero >= 0 && numero <= 2147483600 ? numero : 0;
  const limite = section === "utilisateurs" ? "" : "?limit=" + (pageSize + 1) + "&offset=" + offset;
  const response = await api("/" + section + limite).catch(() => null);
  if (response?.status === 401) redirect("/?session=expiree");
  const resultats: Ligne[] = response?.ok ? await response.json() : [];
  const page = section === "utilisateurs" ? resultats.slice(offset, offset + pageSize + 1) : resultats;
  const lignes = page.slice(0, pageSize);
  const gestion = compte.role === "ADMINISTRATEUR" && geree(section) ? section : null;
  const editeur = base + "/gestion?section=" + section + "&offset=" + offset;
  const comptes = section === "utilisateurs" && compte.role === "ADMINISTRATEUR";
  const statutMessage = params.message === "annulation" ? "Intervention annulée. Créneau libéré."
    : params.message === "suppression" ? "Intervention supprimée."
    : comptes && params.message === "compte" ? "Compte enregistré."
    : gestion && params.message === "ajouter" ? "Fiche créée."
    : gestion && params.message === "modifier" ? "Modifications enregistrées."
    : gestion && params.message === "supprimer" ? "Fiche supprimée."
    : params.message === "creee" ? "Intervention créée." : params.message === "enregistre" ? "Intervention enregistrée."
    : params.message === "refus" ? "Modification impossible. Vérifiez vos droits et les champs saisis." : null;

  return (
    <main className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-8">
          <span className="font-semibold text-teal-950">Suivi de maintenance</span>
          <div className="flex flex-wrap items-center gap-4">
            <span className="break-all text-sm text-slate-600">{compte.email}</span>
            <form action={deconnexion}><Button variant="outline">Se déconnecter</Button></form>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        <section className="rounded-2xl bg-[#123440] px-6 py-9 text-white sm:px-10">
          <p className="mb-3 text-sm font-medium text-teal-200">{roles[compte.role]}</p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">{espace.titre}</h1>
          <p className="mt-4 break-all text-xs text-teal-50/80">Entreprise {compte.entrepriseId}</p>
        </section>
        <nav aria-label="Rubriques" className="my-7 flex flex-wrap gap-2">
          {espace.sections.map(item => (
            <Link key={item} href={sectionLien(item)} aria-current={section === item ? "page" : undefined}
              className={buttonVariants({ variant: section === item ? "default" : "outline" })}>
              {titres[item]}
            </Link>
          ))}
          {compte.role === "ADMINISTRATEUR" && <Link className={buttonVariants({ variant: "outline" })} href={base + "/planning"}>Planning</Link>}
          {compte.role === "ADMINISTRATEUR" && <Link className={buttonVariants({ variant: "outline" })} href={base + "/horaires"}>Horaires et absences</Link>}
        </nav>
        <section className="rounded-2xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-5">
            <h2 className="text-xl font-semibold">{titres[section]}</h2>
            {comptes && <Link className={buttonVariants()} href={base + "/comptes"}>Créer un compte</Link>}
            {gestion && <Link href={editeur} className={buttonVariants()}>Ajouter un {noms[gestion]}</Link>}
            {section === "interventions" && compte.role === "ADMINISTRATEUR" && (
              <Link href={base + "/interventions/nouvelle"} className={buttonVariants()}>Nouvelle intervention</Link>
            )}
          </div>
          {statutMessage && <p role="status" className="mx-5 mb-4 rounded-lg bg-slate-100 p-3 text-sm">{statutMessage}</p>}
          {!response?.ok && <p role="alert" className="px-5 pb-6 text-sm text-slate-700">Cette rubrique est momentanément indisponible.</p>}
          {response?.ok && !lignes.length && <p className="px-5 pb-6 text-sm text-slate-700">Aucun élément à afficher.</p>}
          {!!lignes.length && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-100 text-slate-700">
                  <tr>{colonnes[section].map(([cle, titre]) => <th key={cle} scope="col" className="px-5 py-3">{titre}</th>)}
                    {(gestion || comptes) && <th scope="col" className="px-5 py-3">Actions</th>}
                    {section === "interventions" && <><th scope="col" className="px-5 py-3">Compte rendu</th><th scope="col" className="px-5 py-3">Actions</th></>}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lignes.map(ligne => <tr key={ligne.id} className="align-top">
                    {colonnes[section].map(([cle]) => <td key={cle} className="px-5 py-4">{libelle(cle, ligne[cle])}</td>)}
                    {comptes && <td className="px-5 py-4">
                      {ligne.id === compte.id ? "Votre compte" :
                        <Link className="font-medium text-teal-800 underline" href={base + "/comptes?id=" + ligne.id}>Modifier les accès</Link>}
                    </td>}
                    {gestion && <td className="px-5 py-4">
                      <div className="flex gap-4 font-medium">
                        <Link className="text-teal-800 underline" href={editeur+"&id="+ligne.id}>Modifier</Link>
                        <Link className="text-red-700 underline" href={editeur+"&id="+ligne.id+"&supprimer=oui"}>Supprimer</Link>
                      </div>
                    </td>}
                    {section === "interventions" && <td className="px-5 py-4">
                      {compte.role === "TECHNICIEN" && ligne.statut !== "ANNULEE" ? (
                        <details className="min-w-52">
                          <summary className="cursor-pointer font-medium text-teal-800">Modifier</summary>
                          <form action={modifierMission.bind(null, ligne.id, offset)} className="mt-4 space-y-3">
                            <label className="field">Statut
                              <select name="statut" defaultValue={String(ligne.statut)}>
                                {Object.entries(statuts).map(([valeur, nom]) => <option key={valeur} value={valeur}>{nom}</option>)}
                              </select>
                            </label>
                            <label className="field">Compte rendu<textarea name="compteRendu" rows={3} maxLength={10000} defaultValue={String(ligne.compteRendu ?? "")} /></label>
                            <Button>Enregistrer</Button>
                          </form>
                        </details>
                      ) : <p className="min-w-32 whitespace-pre-wrap break-words">{ligne.compteRendu || "—"}</p>}
                    </td>}
                    {section === "interventions" && <td className="px-5 py-4">
                      {compte.role === "ADMINISTRATEUR" && <div className="mb-2 flex flex-wrap gap-3 font-medium">
                        <Link className="text-teal-800 underline" href={base + "/interventions/" + ligne.id + "/gestion"}>Modifier</Link>
                        {ligne.statut !== "ANNULEE" && ligne.statut !== "TERMINEE" &&
                          <Link className="text-amber-900 underline" href={base + "/interventions/" + ligne.id + "/gestion?mode=annuler"}>Annuler</Link>}
                        <Link className="text-red-800 underline" href={base + "/interventions/" + ligne.id + "/gestion?mode=supprimer"}>Supprimer</Link>
                      </div>}
                      {compte.role === "ADMINISTRATEUR" && ["PLANIFIEE", "A_PLANIFIER"].includes(String(ligne.statut)) &&
                        <Link className="block font-medium text-teal-800 underline" href={base + "/planning?id=" + ligne.id}>Planifier</Link>}
                      <Link className="font-medium text-teal-800 underline" href={base + "/interventions/" + ligne.id}>Pièces jointes</Link>
                      {ligne.statut === "TERMINEE" && (
                        <a className="mt-2 block font-medium text-teal-800 underline"
                          href={base + "/interventions/" + ligne.id + "/rapport"}>Télécharger le rapport PDF</a>
                      )}
                    </td>}
                  </tr>)}
                </tbody>
              </table>
            </div>
          )}
          {(offset > 0 || page.length > pageSize) && (
            <nav aria-label="Pagination" className="flex gap-3 px-5 py-4">
              {offset > 0 && <Link className={buttonVariants({ variant: "outline" })} href={sectionLien(section, Math.max(0, offset - pageSize))}>Précédent</Link>}
              {page.length > pageSize && <Link className={buttonVariants({ variant: "outline" })} href={sectionLien(section, offset + pageSize)}>Suivant</Link>}
            </nav>
          )}
        </section>
      </div>
    </main>
  );
}
