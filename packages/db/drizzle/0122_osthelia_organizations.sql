ALTER TABLE "organization_access_roles" DROP CONSTRAINT "organization_access_roles_unique";--> statement-breakpoint
ALTER TABLE "organization_access_roles" DROP CONSTRAINT "organization_access_roles_access_id_organization_access_id_fk";
--> statement-breakpoint
ALTER TABLE "organization_access_roles" ADD COLUMN "organization_id" bigint;--> statement-breakpoint
ALTER TABLE "organization_access_roles" ADD COLUMN "user_id" text;--> statement-breakpoint
UPDATE "organization_access_roles" AS r SET "organization_id" = a."organization_id", "user_id" = a."user_id" FROM "organization_access" AS a WHERE a."id" = r."access_id";--> statement-breakpoint
ALTER TABLE "organization_access_roles" ALTER COLUMN "organization_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_access_roles" ALTER COLUMN "user_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_access_roles" ADD CONSTRAINT "organization_access_roles_member_fk" FOREIGN KEY ("user_id","organization_id") REFERENCES "public"."organization_access"("user_id","organization_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_access_roles" DROP COLUMN "access_id";--> statement-breakpoint
ALTER TABLE "organization_access_roles" ADD CONSTRAINT "organization_access_roles_unique" UNIQUE("organization_id","user_id","role_id");
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "osthelia_synced_at" timestamp with time zone;