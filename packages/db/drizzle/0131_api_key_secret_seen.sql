ALTER TABLE "api_key" ADD COLUMN "secret_seen_by_admin" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
-- Existing partner keys may have been issued by an admin, nothing tells which: all of them are regenerated before getting a scope.
UPDATE "api_key" SET "secret_seen_by_admin" = true WHERE "kind" = 'partner';
