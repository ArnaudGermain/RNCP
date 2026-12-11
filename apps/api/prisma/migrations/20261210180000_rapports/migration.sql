CREATE TABLE "Rapport" (
  "entrepriseId" UUID NOT NULL,
  "interventionId" UUID NOT NULL,
  "revision" UUID NOT NULL DEFAULT gen_random_uuid(),
  "disponible" BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY ("entrepriseId", "interventionId"),
  FOREIGN KEY ("entrepriseId", "interventionId") REFERENCES "Intervention"("entrepriseId", "id")
    ON DELETE CASCADE ON UPDATE RESTRICT
);
CREATE INDEX "Rapport_disponible_idx" ON "Rapport" ("disponible");

-- La demande de génération est enregistrée dans la transaction métier, même si Redis est indisponible.
CREATE FUNCTION actualiser_rapport() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.statut = 'TERMINEE' THEN
    INSERT INTO "Rapport" ("entrepriseId", "interventionId") VALUES (NEW."entrepriseId", NEW.id)
    ON CONFLICT ("entrepriseId", "interventionId")
    DO UPDATE SET revision = gen_random_uuid(), disponible = FALSE;
  ELSE
    DELETE FROM "Rapport" WHERE "entrepriseId" = NEW."entrepriseId" AND "interventionId" = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER intervention_rapport AFTER INSERT OR UPDATE ON "Intervention"
FOR EACH ROW EXECUTE FUNCTION actualiser_rapport();

CREATE FUNCTION photo_rapport() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Sérialiser avec une clôture simultanée.
  PERFORM 1 FROM "Intervention" WHERE id = NEW."interventionId" FOR UPDATE;
  UPDATE "Rapport" SET revision = gen_random_uuid(), disponible = FALSE
  WHERE "entrepriseId" = NEW."entrepriseId" AND "interventionId" = NEW."interventionId";
  RETURN NEW;
END;
$$;
CREATE TRIGGER ajout_photo_rapport AFTER UPDATE OF disponible ON "PieceJointe"
FOR EACH ROW WHEN (NEW.disponible AND NOT OLD.disponible AND NEW."typeMime" LIKE 'image/%')
EXECUTE FUNCTION photo_rapport();

INSERT INTO "Rapport" ("entrepriseId", "interventionId")
SELECT "entrepriseId", id FROM "Intervention" WHERE statut = 'TERMINEE';
