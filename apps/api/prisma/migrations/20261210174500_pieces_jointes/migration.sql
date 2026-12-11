-- CreateTable
CREATE TABLE "PieceJointe" (
    "id" UUID NOT NULL,
    "entrepriseId" UUID NOT NULL,
    "interventionId" UUID NOT NULL,
    "nom" TEXT NOT NULL,
    "typeMime" TEXT NOT NULL,
    "taille" INTEGER NOT NULL,
    "empreinte" TEXT NOT NULL,
    "disponible" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PieceJointe_pkey" PRIMARY KEY ("entrepriseId","interventionId","id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Intervention_entrepriseId_id_key" ON "Intervention"("entrepriseId", "id");

-- AddForeignKey
ALTER TABLE "PieceJointe" ADD CONSTRAINT "PieceJointe_entrepriseId_interventionId_fkey" FOREIGN KEY ("entrepriseId", "interventionId") REFERENCES "Intervention"("entrepriseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

