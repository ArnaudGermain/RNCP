import { BadRequestException, Body, ConflictException, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Put, UseGuards, ValidationPipe } from "@nestjs/common";
import { ApiBearerAuth, ApiConflictResponse, ApiProperty, ApiTags } from "@nestjs/swagger";
import { IsArray, IsInt, Min } from "class-validator";
import { Account, CurrentAccount, JwtGuard, requireAdmin } from "../auth/security";
import { Database } from "../database";

class Regles {
  @ApiProperty() @IsInt() @Min(0) version!: number;
  @ApiProperty({example: [[["08:00","17:00"]],[],[],[],[],[],[]], description:"Lundi à dimanche, heure de Paris. [] désactive la restriction."})
  @IsArray() semaine!: string[][][];
  @ApiProperty({example:[{type:"CONGE",debut:"2027-01-10T00:00",fin:"2027-01-12T00:00"}]})
  @IsArray() absences!: {type:string;debut:string;fin:string}[];
}
function valide(date: string) {
  if (typeof date !== "string" || !/^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(date)) return false;
  const d = new Date(date+"Z");
  return Number.isFinite(+d) && d.toISOString().slice(0,16) === date;
}
function verifier({semaine,absences}: Regles) {
  const heure = (h:string) => typeof h==="string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
  if (![0,7].includes(semaine.length) || semaine.some(jour=>!Array.isArray(jour) ||
    jour.some((p,i)=>!Array.isArray(p) || p.length!==2 || !p.every(heure) || p[0]>=p[1] ||
      (i>0 && jour[i-1][1]>=p[0]))))
    throw new BadRequestException("Ordonnez les plages et fusionnez celles qui se touchent.");
  for (const a of absences) {
    if (!a || !["CONGE","ABSENCE"].includes(a.type) || !valide(a.debut) || !valide(a.fin) ||
        a.fin<=a.debut || Object.keys(a).length!==3)
      throw new BadRequestException("Vérifiez les dates des absences.");
  }
  absences.sort((a,b)=>a.debut.localeCompare(b.debut));
  if (absences.some((a,i)=>i>0 && absences[i-1].fin>a.debut))
    throw new BadRequestException("Deux absences se chevauchent.");
}

@Controller("disponibilites")
@ApiTags("disponibilites")
@ApiBearerAuth("jwt")
@UseGuards(JwtGuard)
export class DisponibilitesController {
  constructor(private readonly db:Database) {}

  @Get()
  liste(@CurrentAccount() compte:Account) {
    requireAdmin(compte);
    return this.db.disponibilite.findMany({where:{entrepriseId:compte.entrepriseId}});
  }

  @Put(":technicienId")
  @ApiConflictResponse({description:"Intervention incompatible ou version obsolète"})
  modifier(@CurrentAccount() compte:Account, @Param("technicienId",ParseUUIDPipe) technicienId:string,
    @Body(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true})) input:Regles) {
    requireAdmin(compte);
    verifier(input);
    const {entrepriseId}=compte;
    const {semaine,absences,version}=input;
    return this.db.$transaction(async tx=>{
      const rows=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "Technicien" WHERE id=${technicienId}::uuid
        AND "entrepriseId"=${entrepriseId}::uuid FOR UPDATE`;
      if (!rows.length) throw new NotFoundException();
      const where={entrepriseId_technicienId:{entrepriseId,technicienId}};
      const current=await tx.disponibilite.findUnique({where});
      if ((current?.version ?? 0)!==version) throw new ConflictException("Planning modifié entre-temps. Rechargez la page.");
      const conflit=await tx.$queryRaw<{titre:string}[]>`SELECT titre FROM "Intervention"
        WHERE "entrepriseId"=${entrepriseId}::uuid AND "technicienId"=${technicienId}::uuid
        AND statut NOT IN ('TERMINEE','ANNULEE') AND "finPrevue">now()
        AND NOT disponible(${JSON.stringify(semaine)}::jsonb,${JSON.stringify(absences)}::jsonb,"planifieePour","finPrevue")
        ORDER BY "planifieePour" LIMIT 1`;
      if (conflit.length) throw new ConflictException("Déplacez d’abord l’intervention « "+conflit[0].titre+" ».");
      const data={semaine,absences,version:version+1};
      return tx.disponibilite.upsert({where,create:{entrepriseId,technicienId,...data},update:data});
    });
  }
}
