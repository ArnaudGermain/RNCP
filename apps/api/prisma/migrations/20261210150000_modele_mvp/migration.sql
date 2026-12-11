-- CreateEnum
CREATE TYPE "TypeIntervention" AS ENUM ('PREVENTIVE', 'CORRECTIVE');

-- CreateEnum
CREATE TYPE "StatutIntervention" AS ENUM ('A_PLANIFIER', 'PLANIFIEE', 'EN_COURS', 'TERMINEE', 'ANNULEE');

-- AlterTable
ALTER TABLE "Entreprise" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "Client" (
    "id" UUID NOT NULL,
    "entrepriseId" UUID NOT NULL,
    "nom" TEXT NOT NULL,
    "email" TEXT,
    "telephone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Client_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Technicien" (
    "id" UUID NOT NULL,
    "entrepriseId" UUID NOT NULL,
    "prenom" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Technicien_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Equipement" (
    "id" UUID NOT NULL,
    "entrepriseId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "nom" TEXT NOT NULL,
    "reference" TEXT,
    "numeroSerie" TEXT,
    "emplacement" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Equipement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contrat" (
    "id" UUID NOT NULL,
    "entrepriseId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "intitule" TEXT NOT NULL,
    "dateDebut" DATE NOT NULL,
    "dateFin" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contrat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Intervention" (
    "id" UUID NOT NULL,
    "entrepriseId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "equipementId" UUID NOT NULL,
    "contratId" UUID,
    "technicienId" UUID,
    "titre" TEXT NOT NULL,
    "description" TEXT,
    "type" "TypeIntervention" NOT NULL,
    "statut" "StatutIntervention" NOT NULL DEFAULT 'A_PLANIFIER',
    "planifieePour" TIMESTAMPTZ(3),
    "compteRendu" TEXT,
    "termineeLe" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Intervention_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Client_entrepriseId_id_key" ON "Client"("entrepriseId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Technicien_entrepriseId_id_key" ON "Technicien"("entrepriseId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Technicien_entrepriseId_email_key" ON "Technicien"("entrepriseId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "Equipement_entrepriseId_clientId_id_key" ON "Equipement"("entrepriseId", "clientId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Contrat_entrepriseId_clientId_id_key" ON "Contrat"("entrepriseId", "clientId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Contrat_entrepriseId_reference_key" ON "Contrat"("entrepriseId", "reference");

-- CreateIndex
CREATE INDEX "Intervention_entrepriseId_clientId_equipementId_idx" ON "Intervention"("entrepriseId", "clientId", "equipementId");

-- CreateIndex
CREATE INDEX "Intervention_entrepriseId_clientId_contratId_idx" ON "Intervention"("entrepriseId", "clientId", "contratId");

-- CreateIndex
CREATE INDEX "Intervention_entrepriseId_technicienId_planifieePour_idx" ON "Intervention"("entrepriseId", "technicienId", "planifieePour");

-- CreateIndex
CREATE INDEX "Intervention_entrepriseId_statut_planifieePour_idx" ON "Intervention"("entrepriseId", "statut", "planifieePour");

-- AddForeignKey
ALTER TABLE "Client" ADD CONSTRAINT "Client_entrepriseId_fkey" FOREIGN KEY ("entrepriseId") REFERENCES "Entreprise"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Technicien" ADD CONSTRAINT "Technicien_entrepriseId_fkey" FOREIGN KEY ("entrepriseId") REFERENCES "Entreprise"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Equipement" ADD CONSTRAINT "Equipement_entrepriseId_clientId_fkey" FOREIGN KEY ("entrepriseId", "clientId") REFERENCES "Client"("entrepriseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Contrat" ADD CONSTRAINT "Contrat_entrepriseId_clientId_fkey" FOREIGN KEY ("entrepriseId", "clientId") REFERENCES "Client"("entrepriseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Intervention" ADD CONSTRAINT "Intervention_entrepriseId_clientId_equipementId_fkey" FOREIGN KEY ("entrepriseId", "clientId", "equipementId") REFERENCES "Equipement"("entrepriseId", "clientId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Intervention" ADD CONSTRAINT "Intervention_entrepriseId_clientId_contratId_fkey" FOREIGN KEY ("entrepriseId", "clientId", "contratId") REFERENCES "Contrat"("entrepriseId", "clientId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Intervention" ADD CONSTRAINT "Intervention_entrepriseId_technicienId_fkey" FOREIGN KEY ("entrepriseId", "technicienId") REFERENCES "Technicien"("entrepriseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Vérifier la période de validité d’un contrat.
ALTER TABLE "Contrat" ADD CONSTRAINT "Contrat_dates_check"
    CHECK ("dateFin" IS NULL OR "dateFin" >= "dateDebut");
