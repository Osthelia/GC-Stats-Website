ALTER TABLE "lol_tournaments" ALTER COLUMN "start_date" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "lol_tournaments" ALTER COLUMN "end_date" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "val_tournaments" ALTER COLUMN "start_date" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "val_tournaments" ALTER COLUMN "end_date" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "lol_stage_qualifications" ADD COLUMN "destination_tournament_id" bigint;--> statement-breakpoint
ALTER TABLE "val_stage_qualifications" ADD COLUMN "destination_tournament_id" bigint;--> statement-breakpoint
ALTER TABLE "lol_stage_qualifications" ADD CONSTRAINT "lol_stage_qualifications_destination_tournament_id_lol_tournaments_id_fk" FOREIGN KEY ("destination_tournament_id") REFERENCES "public"."lol_tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "val_stage_qualifications" ADD CONSTRAINT "val_stage_qualifications_destination_tournament_id_val_tournaments_id_fk" FOREIGN KEY ("destination_tournament_id") REFERENCES "public"."val_tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
UPDATE "lol_stage_qualifications" q SET "destination_tournament_id" = s."tournament_id" FROM "lol_stage_containers" c JOIN "lol_stages" s ON s."id" = c."stage_id" WHERE c."id" = q."destination_container_id" AND q."destination_tournament_id" IS NULL;
--> statement-breakpoint
UPDATE "val_stage_qualifications" q SET "destination_tournament_id" = s."tournament_id" FROM "val_stage_containers" c JOIN "val_stages" s ON s."id" = c."stage_id" WHERE c."id" = q."destination_container_id" AND q."destination_tournament_id" IS NULL;
