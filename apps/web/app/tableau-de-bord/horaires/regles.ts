export type Absence = {type:string; debut:string; fin:string};
export type Regles = {technicienId:string;version:number;semaine:string[][][];absences:Absence[]};
export function indisponible(r:Regles|undefined, day:string, start:string, end:string) {
  if (!r) return "";
  const absence = r.absences.find(a=>a.debut < day+"T"+end && a.fin > day+"T"+start);
  if (absence) return absence.type==="CONGE" ? "En congé" : "Absent";
  const index = (new Date(day+"T12:00Z").getUTCDay()+6)%7;
  if (r.semaine.length && !r.semaine[index].some(([a,b])=>a<=start && b>=end)) return "Hors horaires";
  return "";
}
