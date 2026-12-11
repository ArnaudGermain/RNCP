const paris = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
export const local = (iso: string) => paris.format(new Date(iso));
export const jour = (iso: string) => local(iso).slice(0, 10);
export const heure = (iso: string) => local(iso).slice(-5);

// Reject nonexistent or ambiguous clock times at the Paris DST transition.
export function instant(date: string, time: string) {
  if (!/^20\d\d-\d\d-\d\d$/.test(date) || !/^[0-2]\d:[0-5]\d$/.test(time)) return null;
  const attempts = ["+01:00", "+02:00"].map(offset => new Date(date + "T" + time + offset))
    .filter(d => Number.isFinite(+d) && paris.format(d) === date + " " + time);
  return attempts.length === 1 ? attempts[0].toISOString() : null;
}
export function shift(date: string, n: number) {
  return new Date(Date.parse(date + "T12:00Z") + n * 86400000).toISOString().slice(0,10);
}
export type Mission = { id: string; titre: string; technicienId: string | null; statut: string; planifieePour: string | null; finPrevue: string | null };
export type Tech = { id: string; prenom: string; nom: string; actif: boolean };
