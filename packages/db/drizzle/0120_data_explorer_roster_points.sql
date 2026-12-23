-- Roster and ranking points of the Data Explorer. Same contract as the other
-- "cube" views: public data only, ghost teams left out, ghost people and
-- tournaments without their id.

-- One row per stint of a person in a team.
CREATE VIEW "cube"."val_rosters" AS
SELECT
  r."id",
  tm."id" AS "team_id",
  tm."name" AS "team_name",
  CASE WHEN p."is_ghost" THEN NULL ELSE p."id" END AS "player_id",
  p."handle" AS "player_handle",
  p."country_code" AS "player_country_code",
  r."role",
  lower(r."period") AS "joined_at",
  -- Null while on the team, and when the end date is unknown.
  CASE WHEN r."has_left" THEN upper(r."period") END AS "left_at",
  NOT r."has_left" AS "is_current",
  (NOT r."has_left" AND r."inactive_since" IS NOT NULL) AS "is_inactive",
  CASE WHEN r."has_left" THEN upper(r."period") ELSE current_date END - lower(r."period") AS "days_in_team"
FROM "val_roster_memberships" r
JOIN "val_teams" tm ON tm."id" = r."team_id" AND NOT tm."is_ghost"
JOIN "val_people" p ON p."id" = r."person_id";
--> statement-breakpoint

-- One row per source of points of a team, computed like the public ranking
-- (apps/web/src/lib/point-ranking.ts): placements, match win points of a stage
-- and manual adjustments. A ghost tournament has no page but its points count.
CREATE VIEW "cube"."val_points" AS
WITH "ranked_tournaments" AS (
  SELECT "id", "name", "region", "category", "point_type_id", "end_date", "is_ghost"
  FROM "val_tournaments"
  WHERE "point_type_id" IS NOT NULL AND ("active" OR "is_ghost")
),
"sources" AS (
  SELECT
    'placement-' || qr."id" AS "id",
    e."team_id",
    t."point_type_id",
    'placement' AS "point_source",
    NULL::text AS "ranking_category",
    NULL::text AS "adjustment_reason",
    sq."points",
    sq."placement",
    t."id" AS "tournament_id",
    NULL::text AS "stage_name",
    t."end_date"::timestamp AS "awarded_at"
  FROM "val_qualification_results" qr
  JOIN "val_stage_qualifications" sq ON sq."id" = qr."qualification_id" AND sq."destination_type" = 'placement' AND sq."points" IS NOT NULL
  JOIN "val_entrants" e ON e."id" = qr."entrant_id"
  JOIN "ranked_tournaments" t ON t."id" = e."tournament_id"

  UNION ALL

  SELECT
    'match-' || m."id",
    e."team_id",
    t."point_type_id",
    'match_win',
    NULL,
    NULL,
    s."match_win_points",
    NULL,
    t."id",
    s."name",
    m."scheduled_at"::timestamp
  FROM "val_matches" m
  JOIN "val_stage_containers" sc ON sc."id" = m."container_id"
  JOIN "val_stages" s ON s."id" = sc."stage_id" AND s."match_win_points" > 0
  JOIN "ranked_tournaments" t ON t."id" = s."tournament_id"
  JOIN "val_entrants" e ON e."id" = m."winner_id"
  -- A match won against nobody (a BYE) earns nothing.
  WHERE m."status" = 'completed' AND NOT m."is_forfeit" AND m."entrant_a_id" IS NOT NULL AND m."entrant_b_id" IS NOT NULL

  UNION ALL

  SELECT
    'adjustment-' || pe."id",
    pe."team_id",
    pe."point_type_id",
    'adjustment',
    nullif(pe."category", ''),
    pe."reason",
    pe."amount",
    NULL,
    NULL,
    NULL,
    pe."awarded_at"::timestamp
  FROM "val_point_entries" pe
  WHERE pe."qualification_result_id" IS NULL
)
SELECT
  src."id",
  tm."id" AS "team_id",
  tm."name" AS "team_name",
  pt."id" AS "ranking_id",
  pt."name" AS "ranking_name",
  src."point_source",
  src."ranking_category",
  src."adjustment_reason",
  src."points",
  src."placement",
  CASE WHEN t."is_ghost" THEN NULL ELSE t."id" END AS "tournament_id",
  t."name" AS "tournament_name",
  t."region" AS "tournament_region",
  t."category" AS "tournament_category",
  src."stage_name",
  src."awarded_at"
FROM "sources" src
JOIN "val_point_types" pt ON pt."id" = src."point_type_id"
JOIN "val_teams" tm ON tm."id" = src."team_id" AND NOT tm."is_ghost"
LEFT JOIN "ranked_tournaments" t ON t."id" = src."tournament_id";
