-- Additive, idempotent; reservations and existing provider identities are preserved.
ALTER TABLE "StreamProviderClaim" ADD COLUMN IF NOT EXISTS "stopRequestedAt" TIMESTAMP(3);
