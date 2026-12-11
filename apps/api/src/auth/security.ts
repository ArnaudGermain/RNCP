import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { CanActivate, createParamDecorator, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { Utilisateur } from "@prisma/client";
import { isUUID } from "class-validator";
import { Database } from "../database";

export function jwtOptions() {
  const secret = process.env.JWT_SECRET;
  if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) throw new Error("JWT_SECRET doit contenir 32 octets en hexadécimal.");
  return {
    secret: Buffer.from(secret, "hex"),
    signOptions: { algorithm: "HS256" as const, expiresIn: 900, issuer: "maintenance", audience: "maintenance-api" },
  };
}

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 ** 2 },
      (error, key) => error ? reject(error) : resolve(key));
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + (await derive(password, salt)).toString("hex");
}

export async function verifyPassword(password: string, stored?: string) {
  const [salt, hash] = stored?.split(":") ?? ["0".repeat(32), "0".repeat(128)];
  const candidate = await derive(password, salt);
  return timingSafeEqual(candidate, Buffer.from(hash, "hex")) && !!stored;
}

export const publicFields = {
  id: true, entrepriseId: true, email: true, role: true, actif: true, clientId: true, technicienId: true,
} as const;
export type Account = Pick<Utilisateur, keyof typeof publicFields>;

interface AuthRequest {
  headers: { authorization?: string };
  account: Account;
}

export const CurrentAccount = createParamDecorator((_: unknown, context: ExecutionContext) =>
  context.switchToHttp().getRequest<AuthRequest>().account);

export function requireAdmin(account: Account) {
  if (account.role !== "ADMINISTRATEUR") throw new ForbiddenException();
}

@Injectable()
export class JwtGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly db: Database) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const token = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? "")?.[1];
    if (!token) throw new UnauthorizedException();
    let claims;
    try {
      claims = await this.jwt.verifyAsync(token, {
        algorithms: ["HS256"], issuer: "maintenance", audience: "maintenance-api",
      });
    } catch {
      throw new UnauthorizedException();
    }
    if (!isUUID(claims.sub) || !isUUID(claims.entrepriseId) ||
        !Number.isInteger(claims.version) || !Number.isInteger(claims.exp)) throw new UnauthorizedException();
    const account = await this.db.utilisateur.findUnique({
      where: {
        id: claims.sub, entrepriseId: claims.entrepriseId, actif: true, version: claims.version,
        OR: [{ technicienId: null }, { technicien: { actif: true } }],
      },
      select: publicFields,
    });
    if (!account) throw new UnauthorizedException();
    request.account = account;
    return true;
  }
}
