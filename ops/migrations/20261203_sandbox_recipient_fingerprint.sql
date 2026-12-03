-- Legacy approvals remain readable, but require independent re-review before new split checkout.
ALTER TABLE "MarketplaceSettlementOnboarding" ADD COLUMN IF NOT EXISTS "recipientFingerprint" TEXT;
ALTER TABLE "OrganizationSettlementOnboarding" ADD COLUMN IF NOT EXISTS "recipientFingerprint" TEXT;
