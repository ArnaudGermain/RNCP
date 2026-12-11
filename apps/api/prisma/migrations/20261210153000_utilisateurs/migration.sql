-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMINISTRATEUR', 'TECHNICIEN', 'CLIENT');

-- CreateTable
CREATE TABLE "Utilisateur" (
    "id" UUID NOT NULL,
    "entrepriseId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "clientId" UUID,
    "technicienId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Utilisateur_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Utilisateur_entrepriseId_email_key" ON "Utilisateur"("entrepriseId", "email");

-- AddForeignKey
ALTER TABLE "Utilisateur" ADD CONSTRAINT "Utilisateur_entrepriseId_fkey" FOREIGN KEY ("entrepriseId") REFERENCES "Entreprise"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Utilisateur" ADD CONSTRAINT "Utilisateur_entrepriseId_clientId_fkey" FOREIGN KEY ("entrepriseId", "clientId") REFERENCES "Client"("entrepriseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Utilisateur" ADD CONSTRAINT "Utilisateur_entrepriseId_technicienId_fkey" FOREIGN KEY ("entrepriseId", "technicienId") REFERENCES "Technicien"("entrepriseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "Utilisateur" ADD CONSTRAINT "Utilisateur_role_check" CHECK (
  ("role" = 'ADMINISTRATEUR' AND "clientId" IS NULL AND "technicienId" IS NULL) OR
  ("role" = 'TECHNICIEN' AND "technicienId" IS NOT NULL AND "clientId" IS NULL) OR
  ("role" = 'CLIENT' AND "clientId" IS NOT NULL AND "technicienId" IS NULL)
);
