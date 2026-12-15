-- Existing models remain origin-undeclared; never retroactively assert authenticity.
ALTER TABLE "MarketplaceStaticModel" ADD COLUMN IF NOT EXISTS "origin" TEXT NOT NULL DEFAULT 'UNDECLARED';
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='MarketplaceStaticModel_origin_check' AND conrelid='"MarketplaceStaticModel"'::regclass) THEN
  ALTER TABLE "MarketplaceStaticModel" ADD CONSTRAINT "MarketplaceStaticModel_origin_check" CHECK ("origin" IN ('UNDECLARED','SELLER_SUPPLIED','AI_ASSISTED'));
 END IF;
END $$;
