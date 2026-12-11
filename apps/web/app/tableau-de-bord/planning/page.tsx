import { api, profil } from "@/lib/portail";
import { redirect } from "next/navigation";
import Calendrier from "./calendrier";
import { instant, jour, type Mission, type Tech } from "./temps";

async function liste<T>(path: string) {
  const rows: T[] = [];
  for (;;) {
    const response = await api("/" + path + "?limit=100&offset=" + rows.length);
    if (response.status === 401) redirect("/?session=expiree");
    if (!response.ok) throw new Error("Planning indisponible");
    const batch: T[] = await response.json();
    rows.push(...batch);
    if (batch.length < 100) return rows;
  }
}

export default async function Planning({searchParams}: {searchParams: Promise<{id?:string;date?:string;etat?:string}>}) {
  if ((await profil()).role !== "ADMINISTRATEUR") redirect("/tableau-de-bord");
  const [q, missions, equipe] = await Promise.all([searchParams, liste<Mission>("interventions"), liste<Tech>("techniciens")]);
  const disponibilites=await api("/disponibilites");
  if (!disponibilites.ok) throw new Error("Disponibilités indisponibles");
  const today = jour(new Date().toISOString());
  const date = q.date && instant(q.date, "12:00") ? q.date : undefined;
  return <Calendrier key={JSON.stringify(q)+JSON.stringify(missions.map(m=>m.planifieePour))}
    regles={await disponibilites.json()} today={today} date={date} id={q.id} etat={q.etat}
    equipe={equipe.map(({id,prenom,nom,actif})=>({id,prenom,nom,actif}))}
    missions={missions.filter(m=>!["TERMINEE","ANNULEE"].includes(m.statut))
      .map(({id,titre,statut,technicienId,planifieePour,finPrevue})=>({id,titre,statut,technicienId,planifieePour,finPrevue}))}/>;
}
