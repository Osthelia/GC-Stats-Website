CREATE TABLE "val_person_esports_accounts" (
	"puuid" text PRIMARY KEY NOT NULL,
	"person_id" bigint NOT NULL,
	"game_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "val_person_esports_accounts" ADD CONSTRAINT "val_person_esports_accounts_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "val_person_esports_accounts_person_id_idx" ON "val_person_esports_accounts" USING btree ("person_id");
--> statement-breakpoint
-- Copy of the single account each profile could hold.
INSERT INTO "val_person_esports_accounts" ("puuid", "person_id")
SELECT "esports_val_id", "person_id" FROM "val_person_profiles" WHERE "esports_val_id" IS NOT NULL AND "esports_val_id" <> ''
ON CONFLICT ("puuid") DO NOTHING;
--> statement-breakpoint
-- Last name and date each player was seen with on the esports client, whose tag line is always EPVAL.
UPDATE "val_person_esports_accounts" AS "a" SET "game_name" = "s"."game_name", "last_seen_at" = "s"."started_at"
FROM (
  SELECT DISTINCT ON ("p"."person_id") "p"."person_id", split_part("p"."val_name", '#', 1) AS "game_name", "m"."started_at"
  FROM "val_map_player_stats" AS "p"
  INNER JOIN "val_maps" AS "m" ON "m"."id" = "p"."map_id"
  WHERE "p"."val_name" ILIKE '%#EPVAL' AND "m"."started_at" IS NOT NULL
  ORDER BY "p"."person_id", "m"."started_at" DESC
) AS "s"
WHERE "a"."person_id" = "s"."person_id";
