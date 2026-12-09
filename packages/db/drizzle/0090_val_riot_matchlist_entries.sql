CREATE TABLE "val_riot_matchlist_entries" (
	"region" text NOT NULL,
	"puuid" text NOT NULL,
	"api_match_id" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	CONSTRAINT "val_riot_matchlist_entries_region_puuid_api_match_id_pk" PRIMARY KEY("region","puuid","api_match_id")
);
