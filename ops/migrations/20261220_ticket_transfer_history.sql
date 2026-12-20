-- Additive, compatible with old runtimes. Apply as owner in verified app schema.
CREATE TABLE IF NOT EXISTS "TicketTransferHistory" (
 "id" TEXT PRIMARY KEY,
 "formerHolderId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "sourceTicketId" TEXT NOT NULL,
 "eventId" TEXT NOT NULL,
 "eventTitle" TEXT NOT NULL,
 "eventStartsAt" TIMESTAMP(3) NOT NULL,
 "eventEndsAt" TIMESTAMP(3) NOT NULL,
 "eventTimezone" TEXT NOT NULL,
 "organizationName" TEXT NOT NULL,
 "ticketTypeName" TEXT NOT NULL,
 "ticketTypeKind" TEXT NOT NULL,
 "transferredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "TicketTransferHistory_formerHolderId_eventStartsAt_id_idx"
 ON "TicketTransferHistory"("formerHolderId","eventStartsAt","id");
-- Explicit psql variable; only append/read rights, never UPDATE or DELETE.
GRANT SELECT, INSERT ON TABLE "TicketTransferHistory" TO :"app_role";
