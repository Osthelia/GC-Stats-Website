ALTER TABLE "lol_stages" ADD COLUMN "match_win_points" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "val_stages" ADD COLUMN "match_win_points" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lol_point_types" DROP COLUMN "label";--> statement-breakpoint
ALTER TABLE "val_point_types" DROP COLUMN "label";