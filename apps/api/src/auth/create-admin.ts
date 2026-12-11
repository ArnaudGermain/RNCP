import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { isEmail, isUUID } from "class-validator";
import { hashPassword } from "./security";

const db = new PrismaClient();

async function createAdmin() {
  const [entrepriseId, email] = process.argv.slice(2);
  if (!isUUID(entrepriseId) || !isEmail(email)) {
    throw new Error("Indiquez l’UUID de l’entreprise puis l’adresse e-mail.");
  }
  const password = randomBytes(24).toString("base64url");
  await db.utilisateur.create({
    data: {
      entrepriseId, email: email.toLowerCase(), role: "ADMINISTRATEUR",
      passwordHash: await hashPassword(password),
    },
  });
  console.log("Compte créé. Conservez ce mot de passe dans votre gestionnaire de mots de passe.");
  console.log(password);
}

createAdmin().catch(() => {
  console.error("Création impossible. Vérifiez l’entreprise, l’adresse e-mail et son unicité.");
  process.exitCode = 1;
}).finally(() => db.$disconnect());
