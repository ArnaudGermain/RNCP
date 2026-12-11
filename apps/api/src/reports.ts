import { Readable } from "node:stream";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import {
  ConflictException, Controller, Get, Header, Injectable, Logger, NotFoundException,
  OnModuleDestroy, OnModuleInit, Param, ParseUUIDPipe, ServiceUnavailableException, StreamableFile, UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiProduces, ApiTags } from "@nestjs/swagger";
import { Rapport } from "@prisma/client";
import { Queue, Worker } from "bullmq";
import { readScope } from "./auth/access";
import { Account, CurrentAccount, JwtGuard } from "./auth/security";
import { Database } from "./database";
import { Infrastructure } from "./infrastructure";
import { renderReport, reportData } from "./report-pdf";

const queueName = "maintenance-rapports";
function key(row: Rapport) {
  return [row.entrepriseId, row.interventionId, "rapports", row.revision + ".pdf"].join("/");
}

@Injectable()
export class ReportWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReportWorker.name);
  private queue?: Queue<Rapport>;
  private worker?: Worker<Rapport>;
  private timer?: NodeJS.Timeout;
  private scanning = false;

  constructor(private readonly db: Database, private readonly infra: Infrastructure) {}

  onModuleInit() {
    const url = process.env.REDIS_URL;
    if (!url) throw new Error("REDIS_URL manquante");
    this.queue = new Queue(queueName, { connection: { url, maxRetriesPerRequest: 1 } });
    this.worker = new Worker<Rapport>(queueName, job => this.generate(job.data), {
      connection: { url, maxRetriesPerRequest: null }, concurrency: 1,
    });
    this.queue.on("error", error => this.logger.error(error.message));
    this.worker.on("error", error => this.logger.error(error.message));
    this.worker.on("failed", (job, error) => this.logger.warn("Rapport " + job?.id + " : " + error.message));
    this.timer = setInterval(() => void this.schedule(), 5000);
    void this.schedule();
  }

  private async schedule() {
    if (this.scanning || !this.queue) return;
    this.scanning = true;
    try {
      const rows = await this.db.rapport.findMany({ where: { disponible: false } });
      for (const row of rows) {
        await this.queue.add("pdf", row, {
          jobId: row.revision, attempts: 4, backoff: { type: "exponential", delay: 5000 },
          removeOnComplete: true, removeOnFail: true,
        });
      }
    } catch (error) {
      this.logger.warn(error instanceof Error ? error.message : "Planification indisponible");
    } finally {
      this.scanning = false;
    }
  }

  private async generate(row: Rapport) {
    const { entrepriseId, interventionId, revision } = row;
    const mission = await this.db.intervention.findFirst({
      where: { id: interventionId, entrepriseId, statut: "TERMINEE", rapport: { revision, disponible: false } },
      include: reportData,
    });
    if (!mission) return;
    const { client, bucket } = this.infra.attachmentsStorage();
    const pdf = await renderReport(mission, async id => {
      const photo = await client.send(new GetObjectCommand({
        Bucket: bucket, Key: [entrepriseId, interventionId, id].join("/"),
      }), { abortSignal: AbortSignal.timeout(30000) });
      if (!photo.Body) throw new Error("Photo indisponible");
      return photo.Body.transformToByteArray();
    });
    await client.send(new PutObjectCommand({
      Bucket: bucket, Key: key(row), Body: pdf, ContentType: "application/pdf", CacheControl: "private, no-store",
    }), { abortSignal: AbortSignal.timeout(30000) });
    // Une synchronisation mobile a pu changer la révision pendant la génération.
    await this.db.rapport.updateMany({ where: { entrepriseId, interventionId, revision }, data: { disponible: true } });
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.worker?.close();
    await this.queue?.close();
  }
}

@Controller("interventions/:id/rapport")
@ApiTags("Rapports")
@ApiBearerAuth("jwt")
@UseGuards(JwtGuard)
export class ReportsController {
  constructor(private readonly db: Database, private readonly infra: Infrastructure) {}

  @Get()
  @ApiProduces("application/pdf")
  @Header("Cache-Control", "private, no-store")
  async download(@CurrentAccount() account: Account, @Param("id", ParseUUIDPipe) id: string) {
    const row = await this.db.rapport.findFirst({
      where: {
        entrepriseId: account.entrepriseId, interventionId: id,
        intervention: { ...readScope(account, "interventions"), statut: "TERMINEE" },
      },
    });
    if (!row) throw new NotFoundException();
    if (!row.disponible) throw new ConflictException("Rapport en préparation.");
    const { client, bucket } = this.infra.attachmentsStorage();
    try {
      const file = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key(row) }));
      if (!(file.Body instanceof Readable)) throw new Error("Flux indisponible");
      return new StreamableFile(file.Body, {
        type: "application/pdf", length: file.ContentLength, disposition: 'attachment; filename="rapport-' + id + '.pdf"',
      });
    } catch {
      throw new ServiceUnavailableException("Rapport momentanément indisponible.");
    }
  }
}
