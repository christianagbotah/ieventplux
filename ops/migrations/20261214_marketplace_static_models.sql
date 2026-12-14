-- Additive, idempotent. Binary column contains only validated UTF-8 mesh packets,
-- never the original seller GLB or externally addressable files.
CREATE TABLE IF NOT EXISTS "MarketplaceStaticModel" (
  "productId" TEXT PRIMARY KEY REFERENCES "MarketplaceProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "revision" TEXT NOT NULL UNIQUE,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "bytes" BYTEA NOT NULL,
  "byteSize" INTEGER NOT NULL,
  "sha256" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MarketplaceStaticModel_status_check" CHECK ("status" IN ('DRAFT','PUBLISHED')),
  CONSTRAINT "MarketplaceStaticModel_size_check" CHECK ("byteSize" BETWEEN 1 AND 2097152 AND octet_length("bytes") = "byteSize"),
  CONSTRAINT "MarketplaceStaticModel_digest_check" CHECK ("sha256" ~ '^[0-9a-f]{64}$')
);
