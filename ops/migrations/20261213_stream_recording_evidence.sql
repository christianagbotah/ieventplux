BEGIN;
ALTER TABLE "StreamProviderClaim" ADD COLUMN IF NOT EXISTS "recordingId" TEXT, ADD COLUMN IF NOT EXISTS "recordingDurationSeconds" DOUBLE PRECISION, ADD COLUMN IF NOT EXISTS "recordingVerifiedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX IF NOT EXISTS "StreamProviderClaim_recordingId_key" ON "StreamProviderClaim"("recordingId");
COMMIT;
