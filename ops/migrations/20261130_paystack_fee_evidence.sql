-- Nullable additive fields: no backfill of unverified historical amounts.
ALTER TABLE "PlatformSandboxCollectionEvidence" ADD COLUMN IF NOT EXISTS "chargedMinor" INTEGER;
ALTER TABLE "PlatformSandboxCollectionEvidence" ADD COLUMN IF NOT EXISTS "feeMinor" INTEGER;
ALTER TABLE "PlatformSandboxCollectionEvidence" ADD COLUMN IF NOT EXISTS "customerFeeMinor" INTEGER;
