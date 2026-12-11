import { DisponibilitesController } from "./disponibilites";
import type { Contrat, Prisma } from "@prisma/client";
import { resourceController } from "./crud.controller";
import { ClientInput, ContratInput, EquipementInput, InterventionInput, TechnicienInput } from "./dto";

function asDate(value: string | null | undefined) {
  return value == null ? value : new Date(value);
}

function contratResponse(contrat: Contrat) {
  return {
    ...contrat,
    dateDebut: contrat.dateDebut.toISOString().slice(0, 10),
    dateFin: contrat.dateFin?.toISOString().slice(0, 10) ?? null,
  };
}

export const mvpControllers = [
  DisponibilitesController,
  resourceController("clients", ClientInput, db => db.client, input => input),
  resourceController("techniciens", TechnicienInput, db => db.technicien, input => input),
  resourceController("equipements", EquipementInput, db => db.equipement, input => input),
  resourceController<ContratInput, Omit<Prisma.ContratUncheckedCreateInput, "entrepriseId">, Contrat>(
    "contrats", ContratInput, db => db.contrat,
    input => ({ ...input, dateDebut: asDate(input.dateDebut) ?? undefined, dateFin: asDate(input.dateFin) }),
    contratResponse,
  ),
  resourceController<InterventionInput, Omit<Prisma.InterventionUncheckedCreateInput, "entrepriseId">>(
    "interventions", InterventionInput, db => db.intervention,
    input => ({ ...input, finPrevue: asDate(input.finPrevue), planifieePour: asDate(input.planifieePour), termineeLe: asDate(input.termineeLe) }),
  ),
];
