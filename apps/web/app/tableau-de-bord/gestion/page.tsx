import Link from "next/link";
import {notFound,redirect} from "next/navigation";
import {api,profil,type Ligne} from "@/lib/portail";
import {geree,noms,retour,uuid} from "./fiches";
import Formulaire from "./formulaire";

async function listeClients() {
  const clients:{id:string;nom:string;email?:string|null}[]=[];
  for (;;) {
    const response=await api("/clients?limit=100&offset="+clients.length);
    if (!response.ok) throw new Error("Clients indisponibles.");
    const batch=await response.json();
    clients.push(...batch);
    if (batch.length<100) return clients.sort((a,b)=>a.nom.localeCompare(b.nom,"fr"));
  }
}

type Params={section?:string;id?:string;offset?:string;supprimer?:string};

export default async function Gestion({searchParams}:{searchParams:Promise<Params>}) {
  if ((await profil()).role!=="ADMINISTRATEUR") redirect("/tableau-de-bord");
  const {section="",id="",offset="0",supprimer}=await searchParams;
  const position=Number(offset), suppression=supprimer==="oui";
  if (!geree(section) || (id && !uuid.test(id)) || (suppression && !id) ||
      !Number.isSafeInteger(position) || position<0 || position>2147483600) notFound();
  const [response,clients]=await Promise.all([
    id ? api("/"+section+"/"+id) : null,
    !suppression && ["equipements","contrats"].includes(section) ? listeClients() : [],
  ]);
  if (response?.status===404) notFound();
  if (response && !response.ok) throw new Error("Fiche indisponible.");
  const fiche:Ligne=response?await response.json():{id:"",actif:true};
  const titre=suppression?"Supprimer":id?"Modifier":"Créer";
  const article=id?(section==="equipements"?"l’":"le "):"un ";
  return <main className="min-h-screen bg-slate-50 px-4 py-10">
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href={retour(section,position)} className="font-medium text-teal-800">← Retour à la liste</Link>
      <section className="mt-6 space-y-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight">{titre} {article}{noms[section]}</h1>
        <Formulaire key={section+id+suppression} section={section} fiche={fiche} suppression={suppression} offset={position} clients={clients}/>
      </section>
    </div>
  </main>;
}
