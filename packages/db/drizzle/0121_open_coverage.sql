CREATE TABLE "open_coverage_links" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"site_id" bigint NOT NULL,
	"external_link_id" text NOT NULL,
	"external_tournament_id" text NOT NULL,
	"tournament_url" text NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"snapshot" jsonb,
	"snapshot_hash" text,
	"synced_at" timestamp with time zone,
	"stale_at" timestamp with time zone,
	"last_error" text,
	"applied_hash" text,
	"applied_at" timestamp with time zone,
	"tournament_id" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "open_coverage_mappings" (
	"site_id" bigint NOT NULL,
	"kind" text NOT NULL,
	"external_id" text NOT NULL,
	"local_id" bigint NOT NULL,
	CONSTRAINT "open_coverage_mappings_site_id_kind_external_id_pk" PRIMARY KEY("site_id","kind","external_id")
);
--> statement-breakpoint
CREATE TABLE "open_coverage_sites" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"origin" text NOT NULL,
	"name" text NOT NULL,
	"data_license_name" text NOT NULL,
	"data_license_url" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "open_coverage_links" ADD CONSTRAINT "open_coverage_links_site_id_open_coverage_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."open_coverage_sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "open_coverage_links" ADD CONSTRAINT "open_coverage_links_tournament_id_val_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."val_tournaments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "open_coverage_mappings" ADD CONSTRAINT "open_coverage_mappings_site_id_open_coverage_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."open_coverage_sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "open_coverage_links_tournament_unique" ON "open_coverage_links" USING btree ("site_id","external_tournament_id");--> statement-breakpoint
CREATE INDEX "open_coverage_links_stale_idx" ON "open_coverage_links" USING btree ("stale_at") WHERE "open_coverage_links"."stale_at" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "open_coverage_sites_origin_unique" ON "open_coverage_sites" USING btree ("origin");