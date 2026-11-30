-- Additive only: historical invoices are deliberately not guessed/backfilled.
ALTER TABLE "Invoice" ADD COLUMN IF NOT EXISTS "purchasePlanId" TEXT;
ALTER TABLE "Invoice" ADD COLUMN IF NOT EXISTS "purchasePeriodDays" INTEGER;
