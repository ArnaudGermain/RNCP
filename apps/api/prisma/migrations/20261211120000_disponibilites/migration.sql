BEGIN;
CREATE TABLE "Disponibilite" (
  "entrepriseId" uuid NOT NULL,
  "technicienId" uuid NOT NULL,
  version integer NOT NULL,
  semaine jsonb NOT NULL,
  absences jsonb NOT NULL,
  PRIMARY KEY ("entrepriseId","technicienId"),
  FOREIGN KEY ("entrepriseId","technicienId") REFERENCES "Technicien"("entrepriseId",id) ON DELETE CASCADE ON UPDATE RESTRICT
);

-- Local wall-clock values, Monday = 0. An empty week means unrestricted.
CREATE FUNCTION disponible(sem jsonb, exceptions jsonb, debut timestamptz, fin timestamptz)
RETURNS boolean LANGUAGE sql STABLE AS $$
  WITH heures AS (SELECT debut AT TIME ZONE 'Europe/Paris' AS d, fin AT TIME ZONE 'Europe/Paris' AS f)
  SELECT (sem = '[]'::jsonb OR EXISTS (
    SELECT FROM jsonb_array_elements(sem -> (extract(isodow FROM d)::int - 1)) p
    WHERE d::date = f::date AND d::time >= (p->>0)::time AND f::time <= (p->>1)::time
  )) AND NOT EXISTS (
    SELECT FROM jsonb_array_elements(exceptions) a
    WHERE (a->>'debut')::timestamp < f AND (a->>'fin')::timestamp > d
  ) FROM heures
$$;

CREATE FUNCTION verifier_disponibilite() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."planifieePour" IS NOT NULL AND NEW.statut NOT IN ('ANNULEE','TERMINEE') AND EXISTS (
    SELECT FROM "Disponibilite" WHERE "entrepriseId"=NEW."entrepriseId" AND "technicienId"=NEW."technicienId"
      AND NOT disponible(semaine,absences,NEW."planifieePour",NEW."finPrevue")
  ) THEN RAISE EXCEPTION 'hors_disponibilite' USING ERRCODE='23P01'; END IF;
  RETURN NEW;
END $$;
-- Runs after controle_planning, which holds a shared lock on the technician.
CREATE TRIGGER disponibilite_planning BEFORE INSERT OR UPDATE OF "technicienId","planifieePour","finPrevue",statut
ON "Intervention" FOR EACH ROW EXECUTE FUNCTION verifier_disponibilite();
COMMIT;
