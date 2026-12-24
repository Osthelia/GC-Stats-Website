ALTER TABLE "organizations" ADD COLUMN "osthelia_logo_pending" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "osthelia_link_pending" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "osthelia_deleted_at" timestamp with time zone;