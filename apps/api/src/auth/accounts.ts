import {
  BadRequestException, Body, ConflictException, Controller, Get, Header, HttpCode, NotFoundException,
  Param, ParseUUIDPipe, Patch, Post, Put, UnauthorizedException, UseGuards, UsePipes, ValidationPipe,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { createHash, randomBytes } from "node:crypto";
import { Logger } from "@nestjs/common";
import nodemailer from "nodemailer";
import { ApiBearerAuth, ApiOkResponse, ApiProperty, ApiPropertyOptional, ApiTags, OmitType } from "@nestjs/swagger";
import { Prisma, Role } from "@prisma/client";
import { IsBoolean, IsEmail, IsEnum, IsOptional, IsString, IsUUID, Length, MaxLength } from "class-validator";
import { Database } from "../database";
import { Account, CurrentAccount, hashPassword, JwtGuard, publicFields, requireAdmin, verifyPassword } from "./security";

class Credentials {
  @ApiProperty({ format: "email" }) @IsEmail() @MaxLength(254) email!: string;
  @ApiProperty({ format: "password", minLength: 12, maxLength: 128, writeOnly: true })
  @IsString() @Length(12, 128) password!: string;
}

class Login extends Credentials {
  @ApiProperty({ format: "uuid" }) @IsUUID() entrepriseId!: string;
}

class PasswordResetRequest {
  @ApiProperty({ format: "email" }) @IsEmail() @MaxLength(254) email!: string;
  @ApiProperty({ format: "uuid" }) @IsUUID() entrepriseId!: string;
}

class PasswordResetConfirmation {
  @ApiProperty({ minLength: 32, maxLength: 100 }) @IsString() @Length(32, 100) token!: string;
  @ApiProperty({ format: "password", minLength: 12, maxLength: 128 })
  @IsString() @Length(12, 128) password!: string;
}

class CreateAccount extends Credentials {
  @ApiProperty({ enum: Role }) @IsEnum(Role) role!: Role;
  @ApiPropertyOptional({ format: "uuid" }) @IsOptional() @IsUUID() technicienId?: string;
  @ApiPropertyOptional({ format: "uuid" }) @IsOptional() @IsUUID() clientId?: string;
}

class UpdateAccount extends OmitType(CreateAccount, ["password"] as const) {
  @ApiProperty() @IsBoolean() actif!: boolean;
}

function identity(input: CreateAccount | UpdateAccount) {
  if ((input.role === "TECHNICIEN") !== !!input.technicienId ||
      (input.role === "CLIENT") !== !!input.clientId) {
    throw new BadRequestException("Le rattachement doit correspondre au rôle.");
  }
  return {
    email: input.email.toLowerCase(),
    role: input.role,
    clientId: input.clientId ?? null,
    technicienId: input.technicienId ?? null,
  };
}

function accountError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") throw new ConflictException("Adresse déjà utilisée.");
    if (error.code === "P2003") throw new BadRequestException("Rattachement invalide.");
    if (error.code === "P2025") throw new NotFoundException();
  }
  throw error;
}

class Activation {
  @ApiProperty() @IsBoolean() actif!: boolean;
}

const validation = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });

@Controller("auth")
@ApiTags("Authentification")
@UsePipes(validation)
export class AuthController {
  constructor(private readonly db: Database, private readonly jwt: JwtService) {}

  @Post("password-reset")
  @HttpCode(202)
  @Header("Cache-Control", "no-store")
  async requestPasswordReset(@Body() input: PasswordResetRequest) {
    const email = input.email.toLowerCase();
    const account = await this.db.utilisateur.findUnique({
      where: { entrepriseId_email: { entrepriseId: input.entrepriseId, email } },
      select: { id: true, email: true, actif: true },
    });
    if (account?.actif) {
      const token = randomBytes(32).toString("base64url");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      await this.db.passwordResetToken.deleteMany({ where: { utilisateurId: account.id } });
      await this.db.passwordResetToken.create({
        data: { tokenHash, utilisateurId: account.id, expiresAt: new Date(Date.now() + 30 * 60_000) },
      });
      const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASSWORD, MAIL_FROM, WEB_URL } = process.env;
      if (!SMTP_HOST || !MAIL_FROM || !WEB_URL) {
        new Logger(AuthController.name).error("Réinitialisation ignorée, configuration SMTP incomplète.");
        await this.db.passwordResetToken.deleteMany({ where: { tokenHash } });
        return { message: "Si le compte existe, un lien de réinitialisation va être envoyé." };
      }
      try {
        const transport = nodemailer.createTransport({
          host: SMTP_HOST, port: Number(SMTP_PORT || 587), secure: SMTP_SECURE === "true",
          auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASSWORD || "" } : undefined,
        });
        const link = new URL("/reinitialiser-mot-de-passe", WEB_URL);
        link.searchParams.set("token", token);
        await transport.sendMail({
          from: MAIL_FROM, to: account.email, subject: "Réinitialiser votre mot de passe",
          text: "Ce lien est valable 30 minutes et ne peut être utilisé qu’une seule fois.\n" + link.toString() +
            "\nSi vous n’avez pas demandé cette réinitialisation, ignorez ce message.",
          html: '<p>Une demande de réinitialisation a été faite pour votre compte.</p><p><a href="' +
            link.toString() + '">Choisir un nouveau mot de passe</a></p><p>Ce lien expire dans 30 minutes et ne peut être utilisé qu’une fois.</p><p>Ignorez ce message si vous n’êtes pas à l’origine de la demande.</p>',
        });
        await transport.close();
      } catch {
        new Logger(AuthController.name).error("Échec d’envoi du courriel de réinitialisation.");
        await this.db.passwordResetToken.deleteMany({ where: { tokenHash } });
      }
    }
    return { message: "Si le compte existe, un lien de réinitialisation va être envoyé." };
  }

  @Post("password-reset/confirm")
  @HttpCode(204)
  async resetPassword(@Body() input: PasswordResetConfirmation) {
    if (typeof input.token !== "string" || input.token.length > 100 ||
        typeof input.password !== "string" || input.password.length < 12 || input.password.length > 128) {
      throw new BadRequestException("Lien invalide ou expiré.");
    }
    const tokenHash = createHash("sha256").update(input.token).digest("hex");
    const now = new Date();
    const account = await this.db.$transaction(async tx => {
      const token = await tx.passwordResetToken.findUnique({ where: { tokenHash } });
      if (!token || token.expiresAt <= now) throw new BadRequestException("Lien invalide ou expiré.");
      const consumed = await tx.passwordResetToken.deleteMany({ where: { tokenHash, expiresAt: { gt: now } } });
      if (consumed.count !== 1) throw new BadRequestException("Lien invalide ou expiré.");
      return tx.utilisateur.update({
        where: { id: token.utilisateurId },
        data: { passwordHash: await hashPassword(input.password), version: { increment: 1 } },
        select: publicFields,
      });
    });
    await this.db.passwordResetToken.deleteMany({ where: { utilisateurId: account.id } });
  }

  @Post("login")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ schema: { type: "object", properties: {
    accessToken: { type: "string" }, expiresIn: { type: "integer", example: 900 },
  } } })
  async login(@Body() input: Login) {
    const account = await this.db.utilisateur.findUnique({
      where: { entrepriseId_email: { entrepriseId: input.entrepriseId, email: input.email.toLowerCase() } },
      include: { technicien: { select: { actif: true } } },
    });
    const valid = await verifyPassword(input.password, account?.passwordHash);
    if (!valid || !account?.actif || account.technicien?.actif === false) {
      throw new UnauthorizedException("Identifiants invalides.");
    }
    const accessToken = await this.jwt.signAsync({
      sub: account.id, entrepriseId: account.entrepriseId, version: account.version,
    });
    return { accessToken, expiresIn: 900 };
  }

  @Get("me")
  @UseGuards(JwtGuard)
  @ApiBearerAuth("jwt")
  me(@CurrentAccount() account: Account) {
    return account;
  }
}

@Controller("utilisateurs")
@ApiTags("Comptes administrés")
@UseGuards(JwtGuard)
@ApiBearerAuth("jwt")
@UsePipes(validation)
export class AccountsController {
  constructor(private readonly db: Database) {}

  @Get()
  list(@CurrentAccount() account: Account) {
    requireAdmin(account);
    return this.db.utilisateur.findMany({ where: { entrepriseId: account.entrepriseId }, select: publicFields });
  }

  @Post()
  async create(@CurrentAccount() account: Account, @Body() input: CreateAccount) {
    requireAdmin(account);
    try {
      return await this.db.utilisateur.create({
        data: {
          entrepriseId: account.entrepriseId,
          ...identity(input),
          passwordHash: await hashPassword(input.password),
        },
        select: publicFields,
      });
    } catch (error) {
      accountError(error);
    }
  }

  @Put(":id")
  async update(
    @CurrentAccount() account: Account,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: UpdateAccount,
  ) {
    requireAdmin(account);
    if (id.toLowerCase() === account.id) throw new BadRequestException("Modification de son propre accès interdite.");
    try {
      return await this.db.utilisateur.update({
        where: { id, entrepriseId: account.entrepriseId },
        data: { ...identity(input), actif: input.actif, version: { increment: 1 } },
        select: publicFields,
      });
    } catch (error) {
      accountError(error);
    }
  }

  @Patch(":id")
  async activate(@CurrentAccount() account: Account, @Param("id", ParseUUIDPipe) id: string, @Body() input: Activation) {
    requireAdmin(account);
    if (id.toLowerCase() === account.id) throw new BadRequestException("Modification de son propre accès interdite.");
    const result = await this.db.utilisateur.updateMany({
      where: { id, entrepriseId: account.entrepriseId },
      data: { actif: input.actif, version: { increment: 1 } },
    });
    if (!result.count) throw new NotFoundException();
    return { actif: input.actif };
  }
}
