CREATE TABLE "PasswordResetToken" (
  "tokenHash" text PRIMARY KEY,
  "utilisateurId" uuid NOT NULL REFERENCES "Utilisateur"("id") ON DELETE CASCADE,
  "expiresAt" timestamptz(3) NOT NULL,
  "createdAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "PasswordResetToken_utilisateurId_idx" ON "PasswordResetToken"("utilisateurId");
CREATE INDEX "PasswordResetToken_expiresAt_idx" ON "PasswordResetToken"("expiresAt");
