-- Views read by the Data Explorer semantic layer (packages/cube). The Cube
-- database role can read the "cube" schema only, so these views must expose
-- public data only: completed maps and matches of active, non ghost
-- tournaments, ghost people and teams without their id.
--
-- A later migration that changes or drops a column used here has to drop and
-- recreate the views around it.
CREATE SCHEMA IF NOT EXISTS "cube";
--> statement-breakpoint

-- One row per player per completed map.
CREATE VIEW "cube"."val_player_map_stats" AS
SELECT
  ps."id",
  mp."id" AS "map_id",
  m."id" AS "match_id",
  t."id" AS "tournament_id",
  t."name" AS "tournament_name",
  t."region" AS "tournament_region",
  t."category" AS "tournament_category",
  s."id" AS "stage_id",
  s."name" AS "stage_name",
  coalesce(mp."started_at", m."scheduled_at") AS "played_at",
  m."patch",
  mp."map_name",
  CASE WHEN p."is_ghost" THEN NULL ELSE p."id" END AS "player_id",
  coalesce(p."handle", ps."val_name") AS "player_handle",
  p."country_code" AS "player_country_code",
  tm."id" AS "team_id",
  coalesce(tm."name", e."display_name") AS "team_name",
  ps."agent_name",
  CASE
    WHEN mp."team_a_score" = mp."team_b_score" OR mp."team_a_score" IS NULL OR mp."team_b_score" IS NULL THEN NULL
    WHEN ps."entrant_id" = CASE WHEN mp."team_a_score" > mp."team_b_score" THEN m."entrant_a_id" ELSE m."entrant_b_id" END THEN 1
    ELSE 0
  END AS "is_win",
  coalesce(r."rounds_played", 0) AS "rounds_played",
  ps."kills",
  ps."deaths",
  ps."assists",
  ps."acs",
  ps."adr",
  ps."kast_percentage"::float8 AS "kast_percentage",
  ps."headshot_percentage"::float8 AS "headshot_percentage",
  ps."first_kills",
  ps."first_deaths",
  ps."trade_kills",
  ps."traded_deaths",
  c."clutches_won",
  c."clutches_played",
  coalesce((ps."multikills" ->> '2k')::int, 0) AS "multikills_2k",
  coalesce((ps."multikills" ->> '3k')::int, 0) AS "multikills_3k",
  coalesce((ps."multikills" ->> '4k')::int, 0) AS "multikills_4k",
  coalesce((ps."multikills" ->> '5k')::int, 0) AS "multikills_5k",
  ps."rating"::float8 AS "rating",
  CASE WHEN ps."rating" IS NOT NULL THEN ps."rating_rounds" END AS "rating_rounds"
FROM "val_map_player_stats" ps
JOIN "val_maps" mp ON mp."id" = ps."map_id" AND mp."is_completed"
JOIN "val_matches" m ON m."id" = mp."match_id"
JOIN "val_stage_containers" sc ON sc."id" = m."container_id"
JOIN "val_stages" s ON s."id" = sc."stage_id"
JOIN "val_tournaments" t ON t."id" = s."tournament_id" AND t."active" AND NOT t."is_ghost"
JOIN "val_entrants" e ON e."id" = ps."entrant_id"
LEFT JOIN "val_teams" tm ON tm."id" = e."team_id" AND NOT tm."is_ghost"
LEFT JOIN "val_people" p ON p."id" = ps."person_id"
LEFT JOIN LATERAL (
  SELECT sum(rs."rounds_played")::int AS "rounds_played"
  FROM "val_map_team_round_summary" rs
  WHERE rs."map_id" = ps."map_id" AND rs."entrant_id" = ps."entrant_id"
) r ON true
CROSS JOIN LATERAL (
  SELECT
    coalesce(sum((cl."value" ->> 'won')::int), 0)::int AS "clutches_won",
    coalesce(sum((cl."value" ->> 'total')::int), 0)::int AS "clutches_played"
  FROM jsonb_each(CASE WHEN jsonb_typeof(ps."clutches") = 'object' THEN ps."clutches" ELSE '{}'::jsonb END) cl
) c;
--> statement-breakpoint

-- One row per team per completed map, from that team's point of view.
CREATE VIEW "cube"."val_map_results" AS
SELECT
  mp."id" * 2 + side."slot" AS "id",
  mp."id" AS "map_id",
  m."id" AS "match_id",
  t."id" AS "tournament_id",
  t."name" AS "tournament_name",
  t."region" AS "tournament_region",
  t."category" AS "tournament_category",
  s."id" AS "stage_id",
  s."name" AS "stage_name",
  coalesce(mp."started_at", m."scheduled_at") AS "played_at",
  m."patch",
  mp."map_name",
  tm."id" AS "team_id",
  coalesce(tm."name", e."display_name") AS "team_name",
  otm."id" AS "opponent_id",
  coalesce(otm."name", oe."display_name") AS "opponent_name",
  CASE WHEN side."own_score" > side."opponent_score" THEN 1 ELSE 0 END AS "is_win",
  side."own_score" AS "rounds_won",
  side."opponent_score" AS "rounds_lost",
  r."attack_rounds_played",
  r."attack_rounds_won",
  r."defense_rounds_played",
  r."defense_rounds_won",
  mp."is_forfeit"
FROM "val_maps" mp
JOIN "val_matches" m ON m."id" = mp."match_id"
JOIN "val_stage_containers" sc ON sc."id" = m."container_id"
JOIN "val_stages" s ON s."id" = sc."stage_id"
JOIN "val_tournaments" t ON t."id" = s."tournament_id" AND t."active" AND NOT t."is_ghost"
CROSS JOIN LATERAL (
  VALUES
    (0, m."entrant_a_id", m."entrant_b_id", mp."team_a_score", mp."team_b_score"),
    (1, m."entrant_b_id", m."entrant_a_id", mp."team_b_score", mp."team_a_score")
) side("slot", "entrant_id", "opponent_entrant_id", "own_score", "opponent_score")
JOIN "val_entrants" e ON e."id" = side."entrant_id"
JOIN "val_entrants" oe ON oe."id" = side."opponent_entrant_id"
LEFT JOIN "val_teams" tm ON tm."id" = e."team_id" AND NOT tm."is_ghost"
LEFT JOIN "val_teams" otm ON otm."id" = oe."team_id" AND NOT otm."is_ghost"
-- Aggregated, never joined row by row: a duplicated summary row must not duplicate the map.
CROSS JOIN LATERAL (
  SELECT
    (sum(rs."rounds_played") FILTER (WHERE rs."side" = 'atk'))::int AS "attack_rounds_played",
    (sum(rs."rounds_won") FILTER (WHERE rs."side" = 'atk'))::int AS "attack_rounds_won",
    (sum(rs."rounds_played") FILTER (WHERE rs."side" = 'def'))::int AS "defense_rounds_played",
    (sum(rs."rounds_won") FILTER (WHERE rs."side" = 'def'))::int AS "defense_rounds_won"
  FROM "val_map_team_round_summary" rs
  WHERE rs."map_id" = mp."id" AND rs."entrant_id" = e."id"
) r
-- A map without a winner (no score, or a tie) is not a map played.
WHERE mp."is_completed" AND mp."team_a_score" <> mp."team_b_score";
--> statement-breakpoint

-- One row per team per completed match, from that team's point of view.
CREATE VIEW "cube"."val_match_results" AS
SELECT
  m."id" * 2 + side."slot" AS "id",
  m."id" AS "match_id",
  t."id" AS "tournament_id",
  t."name" AS "tournament_name",
  t."region" AS "tournament_region",
  t."category" AS "tournament_category",
  s."id" AS "stage_id",
  s."name" AS "stage_name",
  m."scheduled_at" AS "played_at",
  m."patch",
  m."best_of",
  tm."id" AS "team_id",
  coalesce(tm."name", e."display_name") AS "team_name",
  otm."id" AS "opponent_id",
  coalesce(otm."name", oe."display_name") AS "opponent_name",
  CASE WHEN m."winner_id" = e."id" THEN 1 ELSE 0 END AS "is_win",
  side."own_score" AS "maps_won",
  side."opponent_score" AS "maps_lost",
  m."is_forfeit"
FROM "val_matches" m
JOIN "val_stage_containers" sc ON sc."id" = m."container_id"
JOIN "val_stages" s ON s."id" = sc."stage_id"
JOIN "val_tournaments" t ON t."id" = s."tournament_id" AND t."active" AND NOT t."is_ghost"
CROSS JOIN LATERAL (
  VALUES
    (0, m."entrant_a_id", m."entrant_b_id", m."score_a", m."score_b"),
    (1, m."entrant_b_id", m."entrant_a_id", m."score_b", m."score_a")
) side("slot", "entrant_id", "opponent_entrant_id", "own_score", "opponent_score")
JOIN "val_entrants" e ON e."id" = side."entrant_id"
JOIN "val_entrants" oe ON oe."id" = side."opponent_entrant_id"
LEFT JOIN "val_teams" tm ON tm."id" = e."team_id" AND NOT tm."is_ghost"
LEFT JOIN "val_teams" otm ON otm."id" = oe."team_id" AND NOT otm."is_ghost"
-- Draws are not counted.
WHERE m."status" = 'completed' AND m."winner_id" IS NOT NULL;
