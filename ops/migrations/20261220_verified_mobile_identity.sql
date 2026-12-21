BEGIN;
ALTER TABLE "User" ALTER COLUMN "email" DROP NOT NULL;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "verifiedIdentityPhone" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "User_verifiedIdentityPhone_key" ON "User" ("verifiedIdentityPhone");
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='User_login_contact_present' AND conrelid='"User"'::regclass) THEN
  ALTER TABLE "User" ADD CONSTRAINT "User_login_contact_present" CHECK ("email" IS NOT NULL OR "verifiedIdentityPhone" IS NOT NULL);
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='User_verified_mobile_identity_matches' AND conrelid='"User"'::regclass) THEN
  ALTER TABLE "User" ADD CONSTRAINT "User_verified_mobile_identity_matches" CHECK ("verifiedIdentityPhone" IS NULL OR ("phone" IS NOT NULL AND "phone" = "verifiedIdentityPhone" AND "phoneVerifiedAt" IS NOT NULL));
 END IF;
END $$;
COMMIT;
