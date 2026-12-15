BEGIN;

ALTER TABLE "Property"
  ADD COLUMN "mapUrl" VARCHAR(2048),
  ADD COLUMN "latitude" DECIMAL(9,6),
  ADD COLUMN "longitude" DECIMAL(9,6);

ALTER TABLE "Property" ADD CONSTRAINT "Property_coordinates_valid" CHECK (
  ("latitude" IS NULL AND "longitude" IS NULL) OR
  ("latitude" IS NOT NULL AND "longitude" IS NOT NULL
    AND "latitude" BETWEEN -90 AND 90
    AND "longitude" BETWEEN -180 AND 180)
);

COMMIT;
