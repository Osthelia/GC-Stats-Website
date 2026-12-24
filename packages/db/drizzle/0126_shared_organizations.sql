ALTER TABLE "organization_roles" ADD COLUMN "osthelia_id" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "osthelia_id" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "osthelia_logo" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "osthelia_logo_light" text;--> statement-breakpoint
ALTER TABLE "organization_roles" ADD CONSTRAINT "organization_roles_osthelia_id_unique" UNIQUE("osthelia_id");--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_osthelia_id_unique" UNIQUE("osthelia_id");
--> statement-breakpoint
-- Organizations used to take their number from Osthelia ID: put the sequence past the ones already there.
SELECT setval(pg_get_serial_sequence('organizations', 'id'), GREATEST((SELECT COALESCE(MAX("id"), 0) FROM "organizations"), 1));
