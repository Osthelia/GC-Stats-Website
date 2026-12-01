ALTER TABLE "lol_stage_containers" ADD COLUMN "riot_client" text;--> statement-breakpoint
ALTER TABLE "val_person_esports_accounts" ADD COLUMN "checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "val_stage_containers" ADD COLUMN "riot_client" text;--> statement-breakpoint
ALTER TABLE "lol_stage_containers" ADD CONSTRAINT "lol_stage_containers_riot_client_check" CHECK ("lol_stage_containers"."riot_client" IS NULL OR "lol_stage_containers"."riot_client" IN ('esports', 'region'));--> statement-breakpoint
ALTER TABLE "val_stage_containers" ADD CONSTRAINT "val_stage_containers_riot_client_check" CHECK ("val_stage_containers"."riot_client" IS NULL OR "val_stage_containers"."riot_client" IN ('esports', 'region'));