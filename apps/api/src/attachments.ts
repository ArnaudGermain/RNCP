import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { Readable } from "node:stream";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header, Headers,
  HttpCode, NotFoundException, Param, ParseUUIDPipe, Put, ServiceUnavailableException, StreamableFile,
  UnsupportedMediaTypeException, UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiHeader, ApiOperation, ApiProduces, ApiTags } from "@nestjs/swagger";
import { Account, CurrentAccount, JwtGuard } from "./auth/security";
import { readScope } from "./auth/access";
import { Database } from "./database";
import { Infrastructure } from "./infrastructure";

export const attachmentLimit = 10 * 1024 * 1024;
const fields = { id: true, nom: true, typeMime: true, taille: true, createdAt: true } as const;

function identify(data: Buffer) {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) return "image/png";
  if (data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (data.toString("ascii", 0, 5) === "%PDF-") return "application/pdf";
  throw new UnsupportedMediaTypeException("Formats acceptés : JPEG, PNG, WebP et PDF.");
}

function parseName(value?: string) {
  let name = "";
  try { name = decodeURIComponent(value ?? "").trim(); } catch { throw new BadRequestException("Nom de fichier invalide."); }
  if (!name || name.length > 200 || /[\x00-\x1f\x7f/\\]/.test(name)) {
    throw new BadRequestException("Nom de fichier invalide.");
  }
  return name;
}

@Controller("interventions/:interventionId/pieces-jointes")
@ApiTags("Pièces jointes")
@ApiBearerAuth("jwt")
@UseGuards(JwtGuard)
export class AttachmentsController {
  constructor(private readonly db: Database, private readonly infra: Infrastructure) {}

  private async scope(account: Account, interventionId: string) {
    const filter = readScope(account, "interventions");
    const row = await this.db.intervention.findFirst({ where: { ...filter, id: interventionId }, select: { id: true } });
    if (!row) throw new NotFoundException();
    return { entrepriseId: account.entrepriseId, interventionId: row.id };
  }

  @Get()
  @Header("Cache-Control", "private, no-store")
  async list(@CurrentAccount() account: Account, @Param("interventionId", ParseUUIDPipe) interventionId: string) {
    return this.db.pieceJointe.findMany({
      where: { ...await this.scope(account, interventionId), disponible: true },
      select: fields, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
  }

  @Put(":id")
  @Header("Cache-Control", "private, no-store")
  @HttpCode(200)
  @ApiOperation({ summary: "Déposer un fichier avec un identifiant réutilisable en cas de coupure" })
  @ApiConsumes("application/octet-stream")
  @ApiHeader({ name: "X-Filename", required: true, description: "Nom encodé avec encodeURIComponent" })
  @ApiBody({ schema: { type: "string", format: "binary" } })
  async upload(
    @CurrentAccount() account: Account,
    @Param("interventionId", ParseUUIDPipe) interventionId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("x-filename") filename: string | undefined,
    @Body() data: unknown,
  ) {
    if (account.role === "CLIENT") throw new ForbiddenException();
    const scope = await this.scope(account, interventionId);
    if (!Buffer.isBuffer(data) || !data.length) throw new BadRequestException("Fichier requis.");
    if (data.length > attachmentLimit) throw new BadRequestException("Fichier trop volumineux.");
    const nom = parseName(filename);
    const typeMime = identify(data);
    const empreinte = createHash("sha256").update(data).digest("hex");
    const where = { entrepriseId_interventionId_id: { ...scope, id } };
    const metadata = { ...scope, id, nom, typeMime, taille: data.length, empreinte };
    const existing = await this.db.pieceJointe.upsert({ where, create: metadata, update: {} }).catch(error => {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
      return this.db.pieceJointe.findUniqueOrThrow({ where });
    });
    if (existing.empreinte !== empreinte || existing.nom !== nom) {
      throw new ConflictException("Identifiant déjà utilisé par un autre fichier.");
    }
    if (!existing.disponible) {
      const { client, bucket } = this.infra.attachmentsStorage();
      try {
        await client.send(new PutObjectCommand({
          Bucket: bucket, Key: scope.entrepriseId + "/" + scope.interventionId + "/" + existing.id,
          Body: data, ContentType: typeMime,
        }), { abortSignal: AbortSignal.timeout(20000) });
      } catch {
        throw new ServiceUnavailableException("Stockage indisponible. Réessayez avec le même identifiant.");
      }
      return this.db.pieceJointe.update({ where, data: { disponible: true }, select: fields });
    }
    return this.db.pieceJointe.findUniqueOrThrow({ where, select: fields });
  }

  @Get(":id")
  @Header("Cache-Control", "private, no-store")
  @ApiProduces("application/octet-stream")
  @Header("X-Content-Type-Options", "nosniff")
  async download(
    @CurrentAccount() account: Account,
    @Param("interventionId", ParseUUIDPipe) interventionId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const scope = await this.scope(account, interventionId);
    const row = await this.db.pieceJointe.findUnique({
      where: { entrepriseId_interventionId_id: { ...scope, id }, disponible: true },
    });
    if (!row) throw new NotFoundException();
    const { client, bucket } = this.infra.attachmentsStorage();
    try {
      const file = await client.send(new GetObjectCommand({
        Bucket: bucket, Key: scope.entrepriseId + "/" + scope.interventionId + "/" + row.id,
      }), { abortSignal: AbortSignal.timeout(20000) });
      if (!(file.Body instanceof Readable)) throw new Error("Flux S3 manquant");
      const encoded = encodeURIComponent(row.nom).replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16));
      return new StreamableFile(file.Body, {
        type: row.typeMime, length: row.taille, disposition: "attachment; filename*=UTF-8''" + encoded,
      });
    } catch {
      throw new ServiceUnavailableException("Fichier indisponible.");
    }
  }
}
