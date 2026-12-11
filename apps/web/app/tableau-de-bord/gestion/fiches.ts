export const noms = {
  clients: "client", techniciens: "technicien", equipements: "équipement", contrats: "contrat",
};
export type Section = keyof typeof noms;
export function geree(section: string): section is Section {
  return Object.hasOwn(noms, section);
}
export function retour(section: Section, offset: number) {
  return "/tableau-de-bord?section="+section+"&offset="+offset;
}
export const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

type Champ = [cle:string, label:string, longueur:number, type?:string, facultatif?:boolean];
const client: Champ = ["clientId","Client",36,"client"];
export const champs: Record<Section, Champ[]> = {
  clients: [
    ["nom","Nom ou raison sociale",200], ["email","E-mail",254,"email",true],
    ["telephone","Téléphone",40,"tel",true],
  ],
  techniciens: [
    ["prenom","Prénom",100], ["nom","Nom",100], ["email","E-mail professionnel",254,"email"],
    ["actif","Statut du technicien",0,"statut"],
  ],
  equipements: [
    client, ["nom","Nom de l’équipement",200], ["reference","Référence",100,"text",true],
    ["numeroSerie","Numéro de série",100,"text",true], ["emplacement","Emplacement",250,"text",true],
  ],
  contrats: [
    client, ["reference","Référence",100], ["intitule","Intitulé",200],
    ["dateDebut","Date de début",10,"date"], ["dateFin","Date de fin",10,"date",true],
  ],
};
