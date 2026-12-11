BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "Intervention" ADD COLUMN "finPrevue" timestamptz(3);
UPDATE "Intervention" SET "finPrevue" = "planifieePour" + interval '1 hour' WHERE "planifieePour" IS NOT NULL;
ALTER TABLE "Intervention"
  ADD CONSTRAINT horaires_valides CHECK (
    ("planifieePour" IS NULL AND "finPrevue" IS NULL) OR
    ("planifieePour" IS NOT NULL AND "finPrevue" IS NOT NULL AND "finPrevue" > "planifieePour")
  ),
  ADD CONSTRAINT technicien_occupe EXCLUDE USING gist (
    "entrepriseId" WITH =, "technicienId" WITH =, tstzrange("planifieePour", "finPrevue", '[)') WITH &&
  ) WHERE ("technicienId" IS NOT NULL AND "planifieePour" IS NOT NULL AND statut NOT IN ('ANNULEE','TERMINEE'));

CREATE FUNCTION verifier_planning() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.statut = 'PLANIFIEE' AND (NEW."planifieePour" IS NULL OR NEW."technicienId" IS NULL) THEN
    RAISE EXCEPTION 'planning_incomplet' USING ERRCODE = '23514';
  END IF;
  IF NEW."planifieePour" IS NOT NULL AND NEW.statut NOT IN ('ANNULEE','TERMINEE') THEN
    PERFORM 1 FROM "Technicien" WHERE id = NEW."technicienId" AND "entrepriseId" = NEW."entrepriseId" AND actif FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'technicien_indisponible' USING ERRCODE = '23514'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER controle_planning BEFORE INSERT OR UPDATE OF "technicienId","planifieePour","finPrevue",statut
ON "Intervention" FOR EACH ROW EXECUTE FUNCTION verifier_planning();
COMMIT;
