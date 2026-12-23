ALTER TABLE "lol_match_live_data" ALTER COLUMN "grid_series_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "val_match_live_data" ALTER COLUMN "grid_series_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "lol_tournaments" ADD COLUMN "grid_tournament_id" text;--> statement-breakpoint
ALTER TABLE "val_tournaments" ADD COLUMN "grid_tournament_id" text;