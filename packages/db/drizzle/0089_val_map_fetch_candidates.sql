CREATE TABLE "val_map_fetch_candidates" (
	"map_id" bigint NOT NULL,
	"api_match_id" text NOT NULL,
	"status" text NOT NULL,
	"checks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "val_map_fetch_candidates_map_id_api_match_id_pk" PRIMARY KEY("map_id","api_match_id"),
	CONSTRAINT "val_map_fetch_candidates_status_check" CHECK ("val_map_fetch_candidates"."status" IN ('review', 'ignored', 'dismissed'))
);
--> statement-breakpoint
ALTER TABLE "val_map_fetch_candidates" ADD CONSTRAINT "val_map_fetch_candidates_map_id_val_maps_id_fk" FOREIGN KEY ("map_id") REFERENCES "public"."val_maps"("id") ON DELETE cascade ON UPDATE no action;