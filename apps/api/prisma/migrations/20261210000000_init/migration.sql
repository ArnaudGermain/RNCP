CREATE TABLE "Entreprise" (
    "id" UUID NOT NULL,
    "nom" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Entreprise_pkey" PRIMARY KEY ("id")
);
