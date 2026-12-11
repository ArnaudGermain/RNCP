import { applyDecorators } from "@nestjs/common";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { StatutIntervention, TypeIntervention } from "@prisma/client";
import {
  IsBoolean, IsEmail, IsEnum, IsISO8601, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateIf,
} from "class-validator";

function Text(maxLength: number, optional = false) {
  return applyDecorators(
    optional ? ApiPropertyOptional({ type: String, nullable: true, maxLength }) : ApiProperty({ type: String, maxLength }),
    ...(optional ? [IsOptional()] : []),
    IsString(),
    Matches(/\S/u, { message: "$property ne doit pas être vide" }),
    MaxLength(maxLength),
  );
}

function Email(optional = false) {
  return applyDecorators(
    optional ? ApiPropertyOptional({ type: String, format: "email", nullable: true }) : ApiProperty({ type: String, format: "email" }),
    ...(optional ? [IsOptional()] : []),
    IsEmail(),
    MaxLength(254),
  );
}

function Identifiant(optional = false) {
  return applyDecorators(
    optional ? ApiPropertyOptional({ type: String, format: "uuid", nullable: true }) : ApiProperty({ type: String, format: "uuid" }),
    ...(optional ? [IsOptional()] : []),
    IsUUID(),
  );
}

function DateValue(format: "date" | "date-time", optional = false) {
  return applyDecorators(
    optional ? ApiPropertyOptional({ type: String, format, nullable: true }) : ApiProperty({ type: String, format }),
    ...(optional ? [IsOptional()] : []),
    IsISO8601({ strict: true, strictSeparator: true }),
    Matches(format === "date" ? /^\d{4}-\d{2}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/),
  );
}

export class ClientInput {
  @Text(200) nom!: string;
  @Email(true) email?: string | null;
  @Text(40, true) telephone?: string | null;
}

export class TechnicienInput {
  @Text(100) prenom!: string;
  @Text(100) nom!: string;
  @Email() email!: string;

  @ApiPropertyOptional({ default: true })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  actif?: boolean;
}

export class EquipementInput {
  @Identifiant() clientId!: string;
  @Text(200) nom!: string;
  @Text(100, true) reference?: string | null;
  @Text(100, true) numeroSerie?: string | null;
  @Text(250, true) emplacement?: string | null;
}

export class ContratInput {
  @Identifiant() clientId!: string;
  @Text(100) reference!: string;
  @Text(200) intitule!: string;
  @DateValue("date") dateDebut!: string;
  @DateValue("date", true) dateFin?: string | null;
}

export class InterventionInput {
  @Identifiant() clientId!: string;
  @Identifiant() equipementId!: string;
  @Identifiant(true) contratId?: string | null;
  @Identifiant(true) technicienId?: string | null;
  @Text(200) titre!: string;
  @Text(10000, true) description?: string | null;

  @ApiProperty({ enum: TypeIntervention, enumName: "TypeIntervention" })
  @IsEnum(TypeIntervention)
  type!: TypeIntervention;

  @ApiPropertyOptional({ enum: StatutIntervention, enumName: "StatutIntervention", default: StatutIntervention.A_PLANIFIER })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(StatutIntervention)
  statut?: StatutIntervention;

  @DateValue("date-time", true) finPrevue?: string | null;
  @DateValue("date-time", true) planifieePour?: string | null;
  @Text(10000, true) compteRendu?: string | null;
  @DateValue("date-time", true) termineeLe?: string | null;
}
