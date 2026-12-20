CREATE TABLE IF NOT EXISTS "EnquiryPrivateLocation" (
 "enquiryId" TEXT PRIMARY KEY REFERENCES "ServiceEnquiry"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "sessionId" TEXT NOT NULL,
 "ciphertext" TEXT NOT NULL,
 "startedAt" TIMESTAMP(3) NOT NULL,
 "lastSeenAt" TIMESTAMP(3) NOT NULL,
 "expiresAt" TIMESTAMP(3) NOT NULL,
 CHECK ("startedAt" <= "lastSeenAt" AND "lastSeenAt" < "expiresAt"),
 CHECK ("expiresAt" <= "lastSeenAt" + INTERVAL '60 seconds' AND "expiresAt" <= "startedAt" + INTERVAL '15 minutes')
);
CREATE INDEX IF NOT EXISTS "EnquiryPrivateLocation_expiresAt_idx" ON "EnquiryPrivateLocation"("expiresAt");
GRANT SELECT, INSERT, UPDATE, DELETE ON "EnquiryPrivateLocation" TO :"app_role";
