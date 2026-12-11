import "reflect-metadata";
import { ReportsController, ReportWorker } from "./reports";
import { Controller, Get, Module, ServiceUnavailableException } from "@nestjs/common";
import { NestExpressApplication } from "@nestjs/platform-express";
import { AttachmentsController, attachmentLimit } from "./attachments";
import { NestFactory } from "@nestjs/core";
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { Infrastructure } from "./infrastructure";
import { Database } from "./database";
import { mvpControllers } from "./mvp/controllers";
import { JwtModule } from "@nestjs/jwt";
import { JwtGuard, jwtOptions } from "./auth/security";
import { AccountsController, AuthController } from "./auth/accounts";

@Controller("health")
class HealthController {
  constructor(private readonly infrastructure: Infrastructure) {}

  @Get()
  @ApiOperation({ summary: "Vérifier que l’API répond" })
  @ApiOkResponse({ schema: { example: { status: "ok" } } })
  live() {
    return { status: "ok" };
  }

  @Get("ready")
  @ApiOperation({ summary: "Vérifier PostgreSQL, Redis et le stockage S3" })
  @ApiOkResponse({ schema: { example: { status: "ok" } } })
  @ApiServiceUnavailableResponse({ description: "Un service est indisponible" })
  async ready() {
    try {
      await this.infrastructure.check();
      return { status: "ok" };
    } catch {
      throw new ServiceUnavailableException("Un service est indisponible");
    }
  }
}

@Module({
  imports: [JwtModule.register(jwtOptions())],
  controllers: [HealthController, ReportsController, AuthController, AccountsController, AttachmentsController, ...mvpControllers],
  providers: [Database, Infrastructure, JwtGuard, ReportWorker],
})
class AppModule {}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useBodyParser("raw", { type: "application/octet-stream", limit: attachmentLimit });
  app.enableShutdownHooks();
  const config = new DocumentBuilder().setTitle("API Maintenance").setVersion("0.1.0")
    .addBearerAuth({ type: "http", scheme: "bearer", bearerFormat: "JWT" }, "jwt")
    .build();
  SwaggerModule.setup("docs", app, () => SwaggerModule.createDocument(app, config));
  await app.listen(Number(process.env.PORT ?? 3001), process.env.HOST ?? "127.0.0.1");
}

void bootstrap();
