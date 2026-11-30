BEGIN;
ALTER TABLE "ServiceProviderProfile" ADD COLUMN IF NOT EXISTS "featuredUntil" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "ServiceProviderProfile_featuredUntil_idx" ON "ServiceProviderProfile"("featuredUntil");
COMMIT;
