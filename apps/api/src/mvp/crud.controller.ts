import {
  BadRequestException, Body, ConflictException, Controller, DefaultValuePipe, Delete, Get,
  HttpCode, NotFoundException, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Query, Type,
  UseGuards, ValidationPipe,
} from "@nestjs/common";
import {
  ApiBadRequestResponse, ApiBearerAuth, ApiBody, ApiConflictResponse, ApiCreatedResponse,
  ApiExtraModels, ApiForbiddenResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation,
  ApiParam, ApiProperty, ApiQuery, ApiTags, ApiUnauthorizedResponse, getSchemaPath, PartialType,
} from "@nestjs/swagger";
import { Prisma } from "@prisma/client";
import { Database } from "../database";
import { Account, CurrentAccount, JwtGuard, requireAdmin } from "../auth/security";
import { readScope, updateScope } from "../auth/access";

class ResourceMetadata {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty({ format: "uuid" }) entrepriseId!: string;
  @ApiProperty({ format: "date-time" }) createdAt!: string;
  @ApiProperty({ format: "date-time" }) updatedAt!: string;
}

type Scope = { entrepriseId: string };
type ScopedId = Scope & { id: string };

type Resource<Payload extends object, Result> = {
  findMany(args: {
    where: Scope;
    orderBy: [{ createdAt: "desc" }, { id: "desc" }];
    skip: number;
    take: number;
  }): Promise<Result[]>;
  findUnique(args: { where: ScopedId }): Promise<Result | null>;
  create(args: { data: Payload & Scope }): Promise<Result>;
  update(args: { where: ScopedId; data: Partial<Payload> }): Promise<Result>;
  delete(args: { where: ScopedId }): Promise<unknown>;
};

function handleWriteError(error: unknown, deletion = false): never {
  if (error instanceof Error) {
    if (/technicien_occupe|23P01/.test(error.message)) throw new ConflictException("Ce technicien est indisponible sur ce créneau.");
    if (/horaires_valides|planning_incomplet|technicien_indisponible|22000/.test(error.message)) {
      throw new BadRequestException("Vérifiez les horaires et le technicien actif.");
    }
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2025":
        throw new NotFoundException("Ressource introuvable.");
      case "P2002":
        throw new ConflictException("Une ressource utilise déjà cette valeur unique.");
      case "P2003":
        if (deletion) throw new ConflictException("La ressource est encore référencée.");
        throw new BadRequestException("Un rattachement est introuvable ou incompatible.");
      case "P2004":
        throw new BadRequestException("Les données ne respectent pas les contraintes de la ressource.");
    }
  }
  // Prisma 6 reports PostgreSQL CHECK violations as unknown request errors.
  if (error instanceof Prisma.PrismaClientUnknownRequestError &&
      error.message.includes('code: "23514"') && error.message.includes("Contrat_dates_check")) {
    throw new BadRequestException("La date de fin du contrat doit suivre ou égaler sa date de début.");
  }
  throw error;
}

function validation(expectedType: Type) {
  return new ValidationPipe({
    expectedType, transform: true, whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true,
  });
}

export function resourceController<Input extends object, Payload extends object, Result = unknown>(
  path: string,
  InputDto: Type<Input>,
  resource: (database: Database) => Resource<Payload, Result>,
  normalize: (input: Partial<Input>) => Partial<Payload>,
  serialize: (result: Result) => unknown = result => result,
) {
  const PatchDto = PartialType(InputDto, { skipNullProperties: false });
  Object.defineProperty(PatchDto, "name", { value: InputDto.name.replace(/Input$/, "Patch") });

  const response = { allOf: [{ $ref: getSchemaPath(InputDto) }, { $ref: getSchemaPath(ResourceMetadata) }] };
  const idParam = () => ApiParam({ name: "id", format: "uuid" });

  @Controller(path)
  @UseGuards(JwtGuard)
  @ApiBearerAuth("jwt")
  @ApiTags(path)
  @ApiExtraModels(InputDto, PatchDto, ResourceMetadata)
  @ApiUnauthorizedResponse({ description: "JWT invalide, expiré ou absent" })
  @ApiForbiddenResponse({ description: "Action non autorisée pour ce rôle" })
  class ResourceController {
    constructor(private readonly database: Database) {}

    @Get()
    @ApiOperation({ operationId: `${path}_list`, summary: "Lister les ressources de l’entreprise" })
    @ApiQuery({ name: "offset", required: false, schema: { type: "integer", minimum: 0, default: 0 } })
    @ApiQuery({ name: "limit", required: false, schema: { type: "integer", minimum: 1, maximum: 100, default: 50 } })
    @ApiOkResponse({ schema: { type: "array", items: response } })
    @ApiBadRequestResponse({ description: "Pagination invalide" })
    async list(
      @CurrentAccount() account: Account,
      @Query("offset", new DefaultValuePipe(0), ParseIntPipe) offset: number,
      @Query("limit", new DefaultValuePipe(50), ParseIntPipe) limit: number,
    ) {
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > 2147483647 || limit < 1 || limit > 100) {
        throw new BadRequestException("Pagination invalide.");
      }
      const results = await resource(this.database).findMany({
        where: readScope(account, path), orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: offset, take: limit,
      });
      return results.map(serialize);
    }

    @Get(":id")
    @ApiOperation({ operationId: `${path}_get`, summary: "Consulter une ressource" })
    @idParam()
    @ApiOkResponse({ schema: response })
    @ApiNotFoundResponse({ description: "Ressource introuvable" })
    async get(@CurrentAccount() account: Account, @Param("id", ParseUUIDPipe) id: string) {
      const scope = readScope(account, path);
      const where = { id, entrepriseId: account.entrepriseId, AND: scope };
      const result = await resource(this.database).findUnique({ where });
      if (!result) throw new NotFoundException("Ressource introuvable.");
      return serialize(result);
    }

    @Post()
    @ApiOperation({ operationId: `${path}_create`, summary: "Créer une ressource" })
    @ApiBody({ type: InputDto })
    @ApiCreatedResponse({ schema: response })
    @ApiBadRequestResponse({ description: "Données ou rattachements invalides" })
    @ApiConflictResponse({ description: "Valeur unique déjà utilisée" })
    async create(@CurrentAccount() account: Account, @Body(validation(InputDto)) input: Input) {
      requireAdmin(account);
      const { entrepriseId } = account;
      try {
        const data = normalize(input) as Payload;
        return serialize(await resource(this.database).create({ data: { ...data, entrepriseId } }));
      } catch (error) {
        handleWriteError(error);
      }
    }

    @Patch(":id")
    @ApiOperation({ operationId: `${path}_update`, summary: "Modifier une ressource" })
    @idParam()
    @ApiBody({ type: PatchDto })
    @ApiOkResponse({ schema: response })
    @ApiBadRequestResponse({ description: "Données ou rattachements invalides" })
    @ApiNotFoundResponse({ description: "Ressource introuvable" })
    @ApiConflictResponse({ description: "Valeur unique déjà utilisée" })
    async update(
      @CurrentAccount() account: Account,
      @Param("id", ParseUUIDPipe) id: string,
      @Body(validation(PatchDto)) input: Partial<Input>,
    ) {
      if (Object.values(input).every(value => value === undefined)) {
        throw new BadRequestException("Au moins un champ doit être renseigné.");
      }
      try {
        return serialize(await resource(this.database).update({ where: { id, ...updateScope(account, path, input), ...(path === "interventions" && Object.entries(input).some(([k,v]) => v !== undefined && ["finPrevue","planifieePour"].includes(k)) ? { statut: { in: ["PLANIFIEE", "A_PLANIFIER"] } } : {}) }, data: normalize(input) }));
      } catch (error) {
        handleWriteError(error);
      }
    }

    @Delete(":id")
    @HttpCode(204)
    @ApiOperation({ operationId: `${path}_delete`, summary: "Supprimer une ressource" })
    @idParam()
    @ApiNoContentResponse({ description: "Ressource supprimée" })
    @ApiNotFoundResponse({ description: "Ressource introuvable" })
    @ApiConflictResponse({ description: "Ressource encore référencée" })
    async delete(@CurrentAccount() account: Account, @Param("id", ParseUUIDPipe) id: string) {
      requireAdmin(account);
      const { entrepriseId } = account;
      try {
        await resource(this.database).delete({ where: { id, entrepriseId } });
      } catch (error) {
        handleWriteError(error, true);
      }
    }
  }

  return ResourceController;
}
