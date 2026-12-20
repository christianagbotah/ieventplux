CREATE TABLE IF NOT EXISTS "ProviderServicePresence" (
 "providerId" TEXT PRIMARY KEY REFERENCES "ServiceProviderProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "sessionId" TEXT NOT NULL UNIQUE,
 "areaId" TEXT NOT NULL REFERENCES "ServiceArea"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "startedAt" TIMESTAMP(3) NOT NULL,
 "lastSeenAt" TIMESTAMP(3) NOT NULL,
 "expiresAt" TIMESTAMP(3) NOT NULL,
 CHECK ("startedAt" <= "lastSeenAt" AND "lastSeenAt" < "expiresAt" AND
        "expiresAt" <= "lastSeenAt" + INTERVAL '90 seconds' AND
        "expiresAt" <= "startedAt" + INTERVAL '15 minutes')
);
CREATE INDEX IF NOT EXISTS "ProviderServicePresence_areaId_expiresAt_idx" ON "ProviderServicePresence"("areaId","expiresAt");
CREATE INDEX IF NOT EXISTS "ProviderServicePresence_expiresAt_idx" ON "ProviderServicePresence"("expiresAt");
