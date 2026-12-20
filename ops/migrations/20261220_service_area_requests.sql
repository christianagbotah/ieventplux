CREATE TABLE IF NOT EXISTS "ServiceAreaRequest" (
 "id" TEXT PRIMARY KEY,
 "name" TEXT NOT NULL CHECK (char_length("name") BETWEEN 2 AND 100),
 "region" TEXT NOT NULL,
 "normalizedName" TEXT NOT NULL,
 "latitude" DOUBLE PRECISION,
 "longitude" DOUBLE PRECISION,
 "status" TEXT NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING','APPROVED','REJECTED')),
 "createdBy" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "reviewedBy" TEXT,
 "reviewedAt" TIMESTAMP(3),
 "areaId" TEXT,
 CHECK (("latitude" IS NULL AND "longitude" IS NULL) OR ("latitude" IS NOT NULL AND "longitude" IS NOT NULL AND "latitude" BETWEEN 4 AND 12 AND "longitude" BETWEEN -4 AND 2)),
 UNIQUE ("region","normalizedName")
);
CREATE INDEX IF NOT EXISTS "ServiceAreaRequest_status_createdAt_idx" ON "ServiceAreaRequest"("status","createdAt");
