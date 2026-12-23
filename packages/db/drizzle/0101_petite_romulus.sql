CREATE TABLE "lol_team_external_links" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"external_key" text NOT NULL,
	"label" text NOT NULL,
	"team_id" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lol_team_external_links_source_key_unique" UNIQUE("source","external_key")
);
--> statement-breakpoint
CREATE TABLE "val_team_external_links" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"external_key" text NOT NULL,
	"label" text NOT NULL,
	"team_id" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "val_team_external_links_source_key_unique" UNIQUE("source","external_key")
);
--> statement-breakpoint
ALTER TABLE "lol_team_external_links" ADD CONSTRAINT "lol_team_external_links_team_id_lol_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."lol_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "val_team_external_links" ADD CONSTRAINT "val_team_external_links_team_id_val_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."val_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lol_team_external_links_team_id_idx" ON "lol_team_external_links" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "val_team_external_links_team_id_idx" ON "val_team_external_links" USING btree ("team_id");