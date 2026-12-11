import { ForbiddenException } from "@nestjs/common";
import { Account, requireAdmin } from "./security";

export function readScope(account: Account, path: string) {
  const { entrepriseId, clientId, technicienId } = account;
  if (account.role === "ADMINISTRATEUR") return { entrepriseId };
  if (account.role === "CLIENT" && clientId) {
    if (path === "clients") return { entrepriseId, id: clientId };
    if (["interventions", "equipements", "contrats"].includes(path)) return { entrepriseId, clientId };
  }
  if (account.role === "TECHNICIEN" && technicienId) {
    const interventions = { some: { entrepriseId, technicienId } };
    if (path === "techniciens") return { entrepriseId, id: technicienId };
    if (path === "interventions") return { entrepriseId, technicienId };
    if (path === "equipements") return { entrepriseId, interventions };
    if (path === "clients") return { entrepriseId, equipements: { some: { interventions } } };
  }
  throw new ForbiddenException();
}

export function updateScope(account: Account, path: string, input: object) {
  if (account.role === "TECHNICIEN" && path === "interventions" && account.technicienId) {
    const allowed = ["statut", "compteRendu", "termineeLe"];
    if (Object.entries(input).some(([key, value]) => value !== undefined && !allowed.includes(key))) {
      throw new ForbiddenException("Seuls le statut, le compte rendu et la date de fin sont modifiables.");
    }
    return {
      entrepriseId: account.entrepriseId,
      technicienId: account.technicienId,
      statut: { not: "ANNULEE" as const },
    };
  }
  requireAdmin(account);
  return { entrepriseId: account.entrepriseId };
}
