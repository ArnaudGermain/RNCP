import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { api, profil, statuts, type Ligne } from "@/lib/portail";
import { Button } from "@/components/ui/button";
import { uuid } from "../../../gestion/fiches";

const liste = "/tableau-de-bord?section=interventions";

async function options(section: string) {
  const rows: Ligne[] = [];
  for (;;) {
    const response = await api("/" + section + "?limit=100&offset=" + rows.length);
    if (!response.ok) throw new Error("Chargement des fiches impossible.");
    const batch = await response.json();
    rows.push(...batch);
    if (batch.length < 100) return rows;
  }
}

type Props = {
  params: Promise<{ mission: string }>;
  searchParams: Promise<{ mode?: string; erreur?: string }>;
};

export default async function Gestion({params, searchParams}: Props) {
  if ((await profil()).role !== "ADMINISTRATEUR") redirect("/tableau-de-bord");
  const {mission} = await params;
  const {mode = "modifier", erreur} = await searchParams;
  if (!uuid.test(mission) || !["modifier","annuler","supprimer"].includes(mode)) notFound();
  const path = "/interventions/" + mission;
  const response = await api(path);
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error("Intervention indisponible.");
  const item = await response.json();
  const modifier = mode === "modifier";
  const supprimer = mode === "supprimer";
  const annulation = mode === "annuler";
  if (annulation && ["TERMINEE","ANNULEE"].includes(item.statut)) redirect(liste);
  const [equipements,techniciens,contrats] = modifier
    ? await Promise.all(["equipements","techniciens","contrats"].map(options))
    : [[],[],[]];
  const titre = supprimer ? "Supprimer" : annulation ? "Annuler" : "Modifier";
  const retour = "/tableau-de-bord" + path + "/gestion?mode=" + mode;

  async function valider(form: FormData) {
    "use server";
    if ((await profil()).role !== "ADMINISTRATEUR") redirect("/tableau-de-bord");
    const champ = (key:string) => String(form.get(key) ?? "").trim();
    if (!modifier && champ("confirmation") !== mission) redirect(retour + "&erreur=saisie");
    const actuel = await api(path);
    if (!actuel.ok || (await actuel.json()).updatedAt !== item.updatedAt) redirect(retour + "&erreur=version");
    const statut = annulation ? "ANNULEE" : champ("statut");
    const technicienId = champ("technicienId") || null;
    const libere = statut === "A_PLANIFIER" || statut === "ANNULEE";
    if (modifier) {
      const equipement = equipements.find(e => e.id === champ("equipementId"));
      const tech = techniciens.find(t => t.id === technicienId);
      if (!champ("titre") || !Object.hasOwn(statuts, statut) ||
          (statut === "ANNULEE" && item.statut !== "ANNULEE") ||
          (statut === "PLANIFIEE" && !item.planifieePour) ||
          (["PLANIFIEE","EN_COURS"].includes(statut) && !technicienId) ||
          (technicienId && !tech?.actif && technicienId !== item.technicienId) ||
          equipement?.clientId !== item.clientId) redirect(retour + "&erreur=saisie");
    }
    const data = {
      statut,
      ...(libere ? {planifieePour:null, finPrevue:null} : {}),
      termineeLe: statut === "TERMINEE" ? item.termineeLe || new Date().toISOString() : null,
      ...(modifier ? {
        titre: champ("titre"), description: champ("description") || null,
        compteRendu: champ("compteRendu") || null, type: champ("type"),
        equipementId: champ("equipementId"), contratId: champ("contratId") || null, technicienId,
      } : {}),
    };
    const result = await api(path, supprimer ? {method:"DELETE"} : {
      method:"PATCH", headers:{"Content-Type":"application/json"}, body:JSON.stringify(data),
    }).catch(()=>null);
    if (result?.status === 401) redirect("/?session=expiree");
    if (!result?.ok) redirect(retour + "&erreur=" + (result?.status === 409 ? "conflit" : "saisie"));
    revalidatePath("/tableau-de-bord","layout");
    redirect(liste + "&message=" + (supprimer ? "suppression" : annulation ? "annulation" : "enregistre"));
  }

  return <main className="mx-auto max-w-3xl space-y-6 px-6 py-10">
    <Link className="text-teal-800 underline" href={liste}>← Interventions</Link>
    <h1 className="mt-6 text-3xl font-semibold">{titre} l’intervention</h1>
    {erreur && <p role="alert" className="bg-amber-50 p-4">
      {erreur === "version" ? "La fiche a changé. Vérifiez sa dernière version avant de confirmer." :
       erreur === "conflit" ? (supprimer ? "Des pièces jointes protègent cette intervention. Vous pouvez conserver son historique en l’annulant." : "Ce technicien est indisponible sur ce créneau.") :
       "Opération impossible. Vérifiez les champs et l’affectation du technicien."}</p>}
    <form action={valider} className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
      {modifier ? <>
        <label className="field">Titre<input name="titre" required maxLength={200} defaultValue={item.titre}/></label>
        <label className="field">Équipement du client<select name="equipementId" required defaultValue={item.equipementId}>
          {equipements.filter(e=>e.clientId===item.clientId).map(e=><option key={e.id} value={e.id}>{e.nom} · {e.reference || e.id.slice(0,8)}</option>)}
        </select></label>
        <label className="field">Contrat<select name="contratId" defaultValue={item.contratId || ""}>
          <option value="">Sans contrat</option>
          {contrats.filter(c=>c.clientId===item.clientId).map(c=><option key={c.id} value={c.id}>{c.reference} · {c.intitule}</option>)}
        </select></label>
        <label className="field">Type<select name="type" defaultValue={item.type}>
          <option value="CORRECTIVE">Corrective</option><option value="PREVENTIVE">Préventive</option>
        </select></label>
        <label className="field">Technicien<select name="technicienId" defaultValue={item.technicienId || ""}>
          <option value="">Sans affectation</option>
          {techniciens.filter(t=>t.actif || t.id===item.technicienId).map(t=><option value={t.id} key={t.id}>{t.prenom} {t.nom} · {t.email}</option>)}
        </select></label>
        <label className="field">Statut<select name="statut" defaultValue={item.statut}>
          {Object.entries(statuts).filter(([s])=> (s!=="ANNULEE" || item.statut===s) && (s!=="PLANIFIEE" || item.planifieePour)).map(([s,label])=><option value={s} key={s}>{label}</option>)}
        </select></label>
        <p className="text-sm text-slate-600">« À planifier » libère le créneau. La clôture génère un rapport PDF. Une réouverture retire ce rapport du portail client.</p>
        <label className="field">Description<textarea rows={3} name="description" maxLength={10000} defaultValue={item.description || ""}/></label>
        <label className="field">Compte rendu<textarea rows={4} name="compteRendu" maxLength={10000} defaultValue={item.compteRendu || ""}/></label>
      </> : <>
        <h2 className="text-xl font-semibold">{item.titre}</h2>
        <p>{supprimer ? "La suppression est définitive. Le compte rendu et l’accès au rapport seront perdus." : "L’annulation conserve la fiche et libère le créneau. Vous pourrez rouvrir la mission depuis Modifier."}</p>
        <label className="flex gap-2"><input required type="checkbox" name="confirmation" value={mission}/>Je confirme {supprimer ? "la suppression" : "l’annulation"}.</label>
      </>}
      <Button className={modifier ? "" : "bg-red-700 hover:bg-red-800"}>{modifier ? "Enregistrer" : titre + " l’intervention"}</Button>
    </form>
  </main>;
}
