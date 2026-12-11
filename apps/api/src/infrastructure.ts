import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { Injectable, OnApplicationShutdown } from "@nestjs/common";
import { Database } from "./database";
import { Queue } from "bullmq";

@Injectable()
export class Infrastructure implements OnApplicationShutdown {
  private queue?: Queue;
  private storage?: S3Client;

  constructor(private readonly database: Database) {}

  attachmentsStorage() {
    const { S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = process.env;
    if (!S3_ENDPOINT || !S3_REGION || !S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) {
      throw new Error("Configuration S3 manquante");
    }
    this.storage ??= new S3Client({
      endpoint: S3_ENDPOINT,
      region: S3_REGION,
      forcePathStyle: true,
      credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY },
    });
    return { client: this.storage, bucket: S3_BUCKET };
  }

  async check() {
    const { REDIS_URL } = process.env;
    if (!REDIS_URL) throw new Error("Configuration Redis manquante");
    const { client, bucket } = this.attachmentsStorage();

    this.queue ??= new Queue("maintenance", {
      connection: { url: REDIS_URL, maxRetriesPerRequest: 1, enableOfflineQueue: false, connectTimeout: 2000 },
    });

    await Promise.all([
      this.database.$queryRaw`SELECT 1`,
      this.queue.getJobCounts("waiting"),
      client.send(new HeadBucketCommand({ Bucket: bucket }), {
        abortSignal: AbortSignal.timeout(2000),
      }),
    ]);
  }

  async onApplicationShutdown() {
    this.storage?.destroy();
    await this.queue?.close();
  }
}
