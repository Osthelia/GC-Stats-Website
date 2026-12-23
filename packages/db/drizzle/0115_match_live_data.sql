CREATE TABLE "lol_match_live_data" (
	"match_id" bigint PRIMARY KEY NOT NULL,
	"grid_series_id" text NOT NULL,
	"snapshot" jsonb,
	"attempted_at" timestamp with time zone,
	"fetched_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "val_match_live_data" (
	"match_id" bigint PRIMARY KEY NOT NULL,
	"grid_series_id" text NOT NULL,
	"snapshot" jsonb,
	"attempted_at" timestamp with time zone,
	"fetched_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "lol_match_live_data" ADD CONSTRAINT "lol_match_live_data_match_id_lol_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."lol_matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "val_match_live_data" ADD CONSTRAINT "val_match_live_data_match_id_val_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."val_matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lol_match_live_data_series_unique" ON "lol_match_live_data" USING btree ("grid_series_id");--> statement-breakpoint
CREATE UNIQUE INDEX "val_match_live_data_series_unique" ON "val_match_live_data" USING btree ("grid_series_id");