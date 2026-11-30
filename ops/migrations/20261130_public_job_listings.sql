BEGIN;
CREATE TABLE IF NOT EXISTS "PublicJobListing" (
 "id" TEXT PRIMARY KEY,
 "orgId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "title" TEXT NOT NULL, "description" TEXT NOT NULL, "city" TEXT NOT NULL,
 "country" TEXT NOT NULL DEFAULT 'GH',
 "employmentType" TEXT NOT NULL CHECK ("employmentType" IN ('FULL_TIME','PART_TIME','CONTRACT','INTERNSHIP','TEMPORARY')),
 "applicationInstructions" TEXT NOT NULL,
 "closesAt" TIMESTAMP(3) NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING','PUBLISHED','REJECTED','WITHDRAWN')),
 "publishedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CHECK ("status" <> 'PUBLISHED' OR "publishedAt" IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS "PublicJobListing_status_closesAt_publishedAt_idx" ON "PublicJobListing"("status","closesAt","publishedAt");
CREATE INDEX IF NOT EXISTS "PublicJobListing_orgId_createdAt_idx" ON "PublicJobListing"("orgId","createdAt");
COMMIT;
