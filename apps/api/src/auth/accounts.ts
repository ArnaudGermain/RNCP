import {
  BadRequestException, Body, ConflictException, Controller, Get, Header, HttpCode, NotFoundException,
  Param, ParseUUIDPipe, Patch, Post, Put, UnauthorizedException, UseGuards, UsePipes, ValidationPipe,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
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
