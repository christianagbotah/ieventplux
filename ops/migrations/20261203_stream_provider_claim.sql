CREATE TABLE IF NOT EXISTS "StreamProviderClaim" (
 "broadcastId" TEXT PRIMARY KEY REFERENCES "LiveBroadcast"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 "accountId" TEXT NOT NULL CHECK ("accountId" ~ '^[a-f0-9]{32}$'),
 "operationId" TEXT NOT NULL UNIQUE,
 "inputId" TEXT UNIQUE CHECK ("inputId" IS NULL OR "inputId" ~ '^[a-f0-9]{32}$'),
 state TEXT NOT NULL DEFAULT 'CLAIMED' CHECK (state IN ('CLAIMED','UNKNOWN','DISABLED','STOPPED')),
 "ownerId" TEXT NOT NULL,
 "reservedMinutes" INTEGER NOT NULL CHECK ("reservedMinutes" BETWEEN 1 AND 240),
 "reservedViewerMinutes" INTEGER NOT NULL CHECK ("reservedViewerMinutes" BETWEEN 1 AND 4800000),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CHECK ((state IN ('CLAIMED','UNKNOWN') AND "inputId" IS NULL) OR (state IN ('DISABLED','STOPPED') AND "inputId" IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS "StreamProviderClaim_accountId_state_idx" ON "StreamProviderClaim"("accountId",state);
