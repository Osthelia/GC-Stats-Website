-- The Data Explorer views must also hide the matches of a stage an admin turned off
-- (val_stages.active, the public visibility switch of a stage). Columns are unchanged.
CREATE OR REPLACE VIEW "cube"."val_map_results" AS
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
JOIN "val_tournaments" t ON t."id" = s."tournament_id" AND s."active" AND t."active" AND NOT t."is_ghost"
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

CREATE OR REPLACE VIEW "cube"."val_match_results" AS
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
JOIN "val_tournaments" t ON t."id" = s."tournament_id" AND s."active" AND t."active" AND NOT t."is_ghost"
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
--> statement-breakpoint

CREATE OR REPLACE VIEW "cube"."val_map_context" AS
SELECT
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
  m."best_of",
  mp."map_name",
  mp."order" AS "map_number"
FROM "val_maps" mp
JOIN "val_matches" m ON m."id" = mp."match_id"
JOIN "val_stage_containers" sc ON sc."id" = m."container_id"
JOIN "val_stages" s ON s."id" = sc."stage_id"
JOIN "val_tournaments" t ON t."id" = s."tournament_id" AND s."active" AND t."active" AND NOT t."is_ghost"
WHERE mp."is_completed";
--> statement-breakpoint

CREATE OR REPLACE VIEW "cube"."val_vetos" AS
SELECT
  v."id",
  m."id" AS "match_id",
  t."id" AS "tournament_id", t."name" AS "tournament_name", t."region" AS "tournament_region", t."category" AS "tournament_category",
  s."id" AS "stage_id", s."name" AS "stage_name",
  m."scheduled_at" AS "played_at", m."patch", m."best_of",
  v."map_name",
  e."team_id", e."team_name",
  oe."team_id" AS "opponent_id", oe."team_name" AS "opponent_name",
  v."type" AS "veto_type",
  v."order" AS "veto_order",
  CASE trim(v."side") WHEN 'atk' THEN 'attack' WHEN 'def' THEN 'defense' END AS "picked_side",
  side_picker."team_name" AS "side_picked_by",
  CASE WHEN m."winner_id" IS NOT NULL THEN (m."winner_id" = v."entrant_id")::int END AS "is_match_win",
  -- Null when the map was not played.
  CASE WHEN played."team_a_score" <> played."team_b_score" THEN
    (v."entrant_id" = CASE WHEN played."team_a_score" > played."team_b_score" THEN m."entrant_a_id" ELSE m."entrant_b_id" END)::int
  END AS "is_win"
FROM "val_match_vetos" v
JOIN "val_matches" m ON m."id" = v."match_id" AND m."status" = 'completed'
JOIN "val_stage_containers" sc ON sc."id" = m."container_id"
JOIN "val_stages" s ON s."id" = sc."stage_id"
JOIN "val_tournaments" t ON t."id" = s."tournament_id" AND s."active" AND t."active" AND NOT t."is_ghost"
JOIN "cube"."val_entrant_names" e ON e."entrant_id" = v."entrant_id"
JOIN "cube"."val_entrant_names" oe ON oe."entrant_id" = CASE WHEN v."entrant_id" = m."entrant_a_id" THEN m."entrant_b_id" ELSE m."entrant_a_id" END
LEFT JOIN "cube"."val_entrant_names" side_picker ON side_picker."entrant_id" = v."side_picked_by_entrant_id"
LEFT JOIN LATERAL (
  SELECT mp."team_a_score", mp."team_b_score" FROM "val_maps" mp
  WHERE mp."match_id" = m."id" AND mp."map_name" = v."map_name" AND mp."is_completed"
  ORDER BY mp."order" LIMIT 1
) played ON true;
--> statement-breakpoint

CREATE OR REPLACE VIEW "cube"."val_player_map_stats" AS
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
  CASE WHEN ps."rating" IS NOT NULL THEN ps."rating_rounds" END AS "rating_rounds",
  ps."fall_deaths",
  coalesce((ps."ability_kills" ->> 'ability1')::int, 0) AS "ability1_kills",
  coalesce((ps."ability_kills" ->> 'ability2')::int, 0) AS "ability2_kills",
  coalesce((ps."ability_kills" ->> 'grenade')::int, 0) AS "grenade_kills",
  coalesce((ps."ability_kills" ->> 'ultimate')::int, 0) AS "ultimate_kills",
  coalesce((ps."clutches" -> '1v1' ->> 'won')::int, 0) AS "clutches_1v1_won",
  coalesce((ps."clutches" -> '1v1' ->> 'total')::int, 0) AS "clutches_1v1_played",
  coalesce((ps."clutches" -> '1v2' ->> 'won')::int, 0) AS "clutches_1v2_won",
  coalesce((ps."clutches" -> '1v2' ->> 'total')::int, 0) AS "clutches_1v2_played",
  coalesce((ps."clutches" -> '1v3' ->> 'won')::int, 0) AS "clutches_1v3_won",
  coalesce((ps."clutches" -> '1v3' ->> 'total')::int, 0) AS "clutches_1v3_played",
  coalesce((ps."clutches" -> '1v4' ->> 'won')::int, 0) AS "clutches_1v4_won",
  coalesce((ps."clutches" -> '1v4' ->> 'total')::int, 0) AS "clutches_1v4_played",
  coalesce((ps."clutches" -> '1v5' ->> 'won')::int, 0) AS "clutches_1v5_won",
  coalesce((ps."clutches" -> '1v5' ->> 'total')::int, 0) AS "clutches_1v5_played"
FROM "val_map_player_stats" ps
JOIN "val_maps" mp ON mp."id" = ps."map_id" AND mp."is_completed"
JOIN "val_matches" m ON m."id" = mp."match_id"
JOIN "val_stage_containers" sc ON sc."id" = m."container_id"
JOIN "val_stages" s ON s."id" = sc."stage_id"
JOIN "val_tournaments" t ON t."id" = s."tournament_id" AND s."active" AND t."active" AND NOT t."is_ghost"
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
