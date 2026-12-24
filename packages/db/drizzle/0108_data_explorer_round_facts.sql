-- Round, kill, damage and veto data of the Data Explorer.
--
-- The heavy part (trades, alive counts, clutches, score state) is precomputed
-- in materialized views of the "cube_facts" schema, which the Cube role cannot
-- read. They hold internal ids only and are refreshed by the scheduled job
-- "refresh-explorer-facts". Names and visibility (active, non ghost
-- tournaments, ghost people and teams) are applied live by the "cube" views.
CREATE SCHEMA IF NOT EXISTS "cube_facts";
--> statement-breakpoint

-- One row per kill. "Alive" counts are those just before the kill.
CREATE MATERIALIZED VIEW "cube_facts"."val_kill_facts" AS
WITH "map_players" AS (
  SELECT DISTINCT ON ("map_id", "person_id") "map_id", "person_id", "entrant_id", "agent_name"
  FROM "val_map_player_stats"
  WHERE "person_id" IS NOT NULL
  ORDER BY "map_id", "person_id", "id"
),
"ordered" AS (
  SELECT
    k."id" AS "kill_id",
    r."id" AS "round_id",
    r."map_id",
    k."time_ms",
    k."killer_person_id",
    k."victim_person_id",
    kp."entrant_id" AS "killer_entrant_id",
    vp."entrant_id" AS "victim_entrant_id",
    kp."agent_name" AS "killer_agent",
    vp."agent_name" AS "victim_agent",
    nullif(k."weapon", '') AS "weapon",
    nullif(k."damage_type", '') AS "damage_type",
    coalesce(k."is_secondary_fire", false) AS "is_secondary_fire",
    coalesce(cardinality(k."assistant_person_ids"), 0) AS "assist_count",
    k."assistant_person_ids",
    coalesce(r."plant_site", '') <> '' AND k."time_ms" >= r."plant_time_ms" AS "is_after_plant",
    (row_number() OVER (PARTITION BY r."id" ORDER BY k."time_ms", k."id"))::int AS "kill_order",
    (row_number() OVER (PARTITION BY r."id", k."killer_person_id" ORDER BY k."time_ms", k."id"))::int AS "killer_kill_number",
    (count(*) OVER (PARTITION BY r."id", vp."entrant_id" ORDER BY k."time_ms", k."id" ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING))::int AS "victim_team_deaths_before"
  FROM "val_map_round_kills_raw" k
  JOIN "val_map_rounds_raw" r ON r."id" = k."map_round_id"
  JOIN "val_maps" mp ON mp."id" = r."map_id" AND mp."is_completed"
  LEFT JOIN "map_players" kp ON kp."map_id" = r."map_id" AND kp."person_id" = k."killer_person_id"
  LEFT JOIN "map_players" vp ON vp."map_id" = r."map_id" AND vp."person_id" = k."victim_person_id"
),
-- A trade: the killer of a teammate dies within 3 seconds, as in the stats engine.
"trades" AS (
  SELECT f."kill_id" AS "traded_kill_id", s."kill_id" AS "trade_kill_id"
  FROM "ordered" f
  JOIN "ordered" s ON s."round_id" = f."round_id"
    AND s."victim_person_id" = f."killer_person_id"
    AND s."killer_entrant_id" = f."victim_entrant_id"
    AND s."time_ms" BETWEEN f."time_ms" AND f."time_ms" + 3000
),
"distances" AS (
  SELECT
    "map_round_kill_id" AS "kill_id",
    sqrt(
      power(max("x") FILTER (WHERE "role" = 'killer') - max("x") FILTER (WHERE "role" = 'victim'), 2)
      + power(max("y") FILTER (WHERE "role" = 'killer') - max("y") FILTER (WHERE "role" = 'victim'), 2)
    ) / 100 AS "distance_meters"
  FROM "val_map_round_player_positions_raw"
  WHERE "event_type" = 'kill' AND "role" IN ('killer', 'victim') AND "map_round_kill_id" IS NOT NULL
  GROUP BY "map_round_kill_id"
)
SELECT
  o."kill_id", o."round_id", o."map_id", o."time_ms",
  o."killer_person_id", o."victim_person_id", o."killer_entrant_id", o."victim_entrant_id",
  o."killer_agent", o."victim_agent", o."weapon", o."damage_type", o."is_secondary_fire",
  o."assist_count", o."assistant_person_ids", o."kill_order", o."killer_kill_number",
  coalesce(o."is_after_plant", false) AS "is_after_plant",
  coalesce(o."killer_entrant_id" = o."victim_entrant_id", false) AS "is_teamkill",
  greatest(5 - o."victim_team_deaths_before", 1) AS "victim_team_alive",
  greatest(5 - (o."kill_order" - 1 - o."victim_team_deaths_before"), 0) AS "other_team_alive",
  EXISTS (SELECT 1 FROM "trades" t WHERE t."trade_kill_id" = o."kill_id") AS "is_trade",
  EXISTS (SELECT 1 FROM "trades" t WHERE t."traded_kill_id" = o."kill_id") AS "is_traded",
  d."distance_meters"
FROM "ordered" o
LEFT JOIN "distances" d ON d."kill_id" = o."kill_id";
--> statement-breakpoint
CREATE UNIQUE INDEX "val_kill_facts_kill_idx" ON "cube_facts"."val_kill_facts" ("kill_id");
--> statement-breakpoint
CREATE INDEX "val_kill_facts_round_idx" ON "cube_facts"."val_kill_facts" ("round_id");
--> statement-breakpoint
CREATE INDEX "val_kill_facts_killer_idx" ON "cube_facts"."val_kill_facts" ("killer_person_id");
--> statement-breakpoint
CREATE INDEX "val_kill_facts_victim_idx" ON "cube_facts"."val_kill_facts" ("victim_person_id");
--> statement-breakpoint

-- One row per player per round.
CREATE MATERIALIZED VIEW "cube_facts"."val_round_player_facts" AS
WITH "map_players" AS (
  SELECT DISTINCT ON ("map_id", "person_id") "map_id", "person_id", "entrant_id", "agent_name", "val_name"
  FROM "val_map_player_stats"
  WHERE "person_id" IS NOT NULL
  ORDER BY "map_id", "person_id", "id"
),
"base" AS (
  SELECT DISTINCT ON (l."map_round_id", l."person_id")
    l."map_round_id" AS "round_id",
    r."map_id",
    l."person_id",
    coalesce(p."entrant_id", l."entrant_id") AS "entrant_id",
    p."agent_name",
    p."val_name",
    l."loadout_value",
    l."economy_spent",
    l."economy_remaining",
    nullif(l."weapon", '') AS "weapon",
    nullif(nullif(l."armor", ''), 'None') AS "armor",
    l."score"
  FROM "val_map_round_player_loadouts_raw" l
  JOIN "val_map_rounds_raw" r ON r."id" = l."map_round_id"
  JOIN "val_maps" mp ON mp."id" = r."map_id" AND mp."is_completed"
  LEFT JOIN "map_players" p ON p."map_id" = r."map_id" AND p."person_id" = l."person_id"
  ORDER BY l."map_round_id", l."person_id", l."id"
),
"killing" AS (
  SELECT
    "round_id",
    "killer_person_id" AS "person_id",
    count(*)::int AS "kills",
    count(*) FILTER (WHERE "kill_order" = 1)::int AS "first_kills",
    count(*) FILTER (WHERE "is_trade")::int AS "trade_kills",
    min("time_ms") AS "first_kill_time_ms",
    (array_agg("weapon" ORDER BY "kill_order"))[1] AS "first_kill_weapon",
    count(*) FILTER (WHERE "weapon" = 'Operator')::int AS "operator_kills",
    count(*) FILTER (WHERE "weapon" = 'Outlaw')::int AS "outlaw_kills",
    count(*) FILTER (WHERE "weapon" = 'Marshal')::int AS "marshal_kills",
    count(*) FILTER (WHERE "weapon" = 'Vandal')::int AS "vandal_kills",
    count(*) FILTER (WHERE "weapon" = 'Phantom')::int AS "phantom_kills",
    count(*) FILTER (WHERE "weapon" = 'Guardian')::int AS "guardian_kills",
    count(*) FILTER (WHERE "weapon" = 'Bulldog')::int AS "bulldog_kills",
    count(*) FILTER (WHERE "weapon" = 'Spectre')::int AS "spectre_kills",
    count(*) FILTER (WHERE "weapon" = 'Stinger')::int AS "stinger_kills",
    count(*) FILTER (WHERE "weapon" = 'Judge')::int AS "judge_kills",
    count(*) FILTER (WHERE "weapon" = 'Bucky')::int AS "bucky_kills",
    count(*) FILTER (WHERE "weapon" = 'Odin')::int AS "odin_kills",
    count(*) FILTER (WHERE "weapon" = 'Ares')::int AS "ares_kills",
    count(*) FILTER (WHERE "weapon" = 'Sheriff')::int AS "sheriff_kills",
    count(*) FILTER (WHERE "weapon" = 'Ghost')::int AS "ghost_kills",
    count(*) FILTER (WHERE "weapon" = 'Frenzy')::int AS "frenzy_kills",
    count(*) FILTER (WHERE "weapon" = 'Classic')::int AS "classic_kills",
    count(*) FILTER (WHERE "weapon" = 'Bandit')::int AS "bandit_kills",
    count(*) FILTER (WHERE "weapon" = 'Warden')::int AS "warden_kills",
    count(*) FILTER (WHERE "weapon" = 'Shorty')::int AS "shorty_kills",
    count(*) FILTER (WHERE "damage_type" = 'Melee')::int AS "melee_kills",
    count(*) FILTER (WHERE "damage_type" = 'Ability')::int AS "ability_kills",
    count(*) FILTER (WHERE "weapon" = 'Ultimate')::int AS "ultimate_kills"
  FROM "cube_facts"."val_kill_facts"
  WHERE "killer_person_id" IS NOT NULL AND "killer_person_id" <> "victim_person_id" AND NOT "is_teamkill"
  GROUP BY "round_id", "killer_person_id"
),
"dying" AS (
  SELECT
    "round_id",
    "victim_person_id" AS "person_id",
    count(*)::int AS "deaths",
    bool_or("kill_order" = 1) AS "is_first_death",
    bool_or("is_traded") AS "was_traded",
    min("time_ms") AS "death_time_ms",
    (array_agg("weapon" ORDER BY "kill_order"))[1] AS "death_weapon"
  FROM "cube_facts"."val_kill_facts"
  GROUP BY "round_id", "victim_person_id"
),
"assisting" AS (
  SELECT k."round_id", a."person_id", count(*)::int AS "assists"
  FROM "cube_facts"."val_kill_facts" k
  CROSS JOIN LATERAL unnest(k."assistant_person_ids") a("person_id")
  GROUP BY k."round_id", a."person_id"
),
"dealt" AS (
  SELECT
    "map_round_id" AS "round_id", "attacker_person_id" AS "person_id",
    sum("damage")::int AS "damage", sum("headshots")::int AS "headshots",
    sum("bodyshots")::int AS "bodyshots", sum("legshots")::int AS "legshots"
  FROM "val_map_round_damages_raw"
  WHERE "attacker_person_id" IS NOT NULL
  GROUP BY "map_round_id", "attacker_person_id"
),
"received" AS (
  SELECT "map_round_id" AS "round_id", "receiver_person_id" AS "person_id", sum("damage")::int AS "damage_received"
  FROM "val_map_round_damages_raw"
  GROUP BY "map_round_id", "receiver_person_id"
),
"objectives" AS (
  SELECT "map_round_id" AS "round_id", "person_id", bool_or("role" = 'planter') AS "planted", bool_or("role" = 'defuser') AS "defused"
  FROM "val_map_round_player_positions_raw"
  WHERE "role" IN ('planter', 'defuser')
  GROUP BY "map_round_id", "person_id"
),
-- The kill leaving a team with one player alive, with opponents still up.
"clutch_moments" AS (
  SELECT DISTINCT ON ("round_id", "victim_entrant_id")
    "round_id", "victim_entrant_id" AS "entrant_id", "kill_order", "other_team_alive" AS "opponents"
  FROM "cube_facts"."val_kill_facts"
  WHERE "victim_team_alive" = 2 AND "other_team_alive" > 0
  ORDER BY "round_id", "victim_entrant_id", "kill_order"
),
"clutches" AS (
  SELECT DISTINCT ON (c."round_id", c."entrant_id") c."round_id", b."person_id", least(c."opponents", 5) AS "clutch_opponents"
  FROM "clutch_moments" c
  JOIN "base" b ON b."round_id" = c."round_id" AND b."entrant_id" = c."entrant_id"
  WHERE NOT EXISTS (
    SELECT 1 FROM "cube_facts"."val_kill_facts" k
    WHERE k."round_id" = c."round_id" AND k."victim_person_id" = b."person_id" AND k."kill_order" <= c."kill_order"
  )
  ORDER BY c."round_id", c."entrant_id", b."person_id"
)
SELECT
  b."round_id", b."map_id", b."person_id", b."entrant_id", b."agent_name", b."val_name",
  b."loadout_value", b."economy_spent", b."economy_remaining", b."weapon", b."armor", b."score",
  coalesce(k."kills", 0) AS "kills",
  coalesce(d."deaths", 0) AS "deaths",
  coalesce(a."assists", 0) AS "assists",
  coalesce(dm."damage", 0) AS "damage",
  coalesce(rc."damage_received", 0) AS "damage_received",
  coalesce(dm."headshots", 0) AS "headshots",
  coalesce(dm."bodyshots", 0) AS "bodyshots",
  coalesce(dm."legshots", 0) AS "legshots",
  coalesce(k."first_kills", 0) > 0 AS "is_first_kill",
  coalesce(d."is_first_death", false) AS "is_first_death",
  coalesce(k."trade_kills", 0) AS "trade_kills",
  coalesce(d."was_traded", false) AS "was_traded",
  d."deaths" IS NULL AS "survived",
  (k."kills" IS NOT NULL OR a."assists" IS NOT NULL OR d."deaths" IS NULL OR coalesce(d."was_traded", false)) AS "has_kast",
  coalesce(o."planted", false) AS "planted",
  coalesce(o."defused", false) AS "defused",
  c."clutch_opponents",
  k."first_kill_time_ms",
  k."first_kill_weapon",
  d."death_time_ms",
  d."death_weapon",
  coalesce(k."operator_kills", 0) AS "operator_kills",
  coalesce(k."outlaw_kills", 0) AS "outlaw_kills",
  coalesce(k."marshal_kills", 0) AS "marshal_kills",
  coalesce(k."vandal_kills", 0) AS "vandal_kills",
  coalesce(k."phantom_kills", 0) AS "phantom_kills",
  coalesce(k."guardian_kills", 0) AS "guardian_kills",
  coalesce(k."bulldog_kills", 0) AS "bulldog_kills",
  coalesce(k."spectre_kills", 0) AS "spectre_kills",
  coalesce(k."stinger_kills", 0) AS "stinger_kills",
  coalesce(k."judge_kills", 0) AS "judge_kills",
  coalesce(k."bucky_kills", 0) AS "bucky_kills",
  coalesce(k."odin_kills", 0) AS "odin_kills",
  coalesce(k."ares_kills", 0) AS "ares_kills",
  coalesce(k."sheriff_kills", 0) AS "sheriff_kills",
  coalesce(k."ghost_kills", 0) AS "ghost_kills",
  coalesce(k."frenzy_kills", 0) AS "frenzy_kills",
  coalesce(k."classic_kills", 0) AS "classic_kills",
  coalesce(k."bandit_kills", 0) AS "bandit_kills",
  coalesce(k."warden_kills", 0) AS "warden_kills",
  coalesce(k."shorty_kills", 0) AS "shorty_kills",
  coalesce(k."melee_kills", 0) AS "melee_kills",
  coalesce(k."ability_kills", 0) AS "ability_kills",
  coalesce(k."ultimate_kills", 0) AS "ultimate_kills"
FROM "base" b
LEFT JOIN "killing" k ON k."round_id" = b."round_id" AND k."person_id" = b."person_id"
LEFT JOIN "dying" d ON d."round_id" = b."round_id" AND d."person_id" = b."person_id"
LEFT JOIN "assisting" a ON a."round_id" = b."round_id" AND a."person_id" = b."person_id"
LEFT JOIN "dealt" dm ON dm."round_id" = b."round_id" AND dm."person_id" = b."person_id"
LEFT JOIN "received" rc ON rc."round_id" = b."round_id" AND rc."person_id" = b."person_id"
LEFT JOIN "objectives" o ON o."round_id" = b."round_id" AND o."person_id" = b."person_id"
LEFT JOIN "clutches" c ON c."round_id" = b."round_id" AND c."person_id" = b."person_id";
--> statement-breakpoint
CREATE UNIQUE INDEX "val_round_player_facts_key_idx" ON "cube_facts"."val_round_player_facts" ("round_id", "person_id");
--> statement-breakpoint
CREATE INDEX "val_round_player_facts_person_idx" ON "cube_facts"."val_round_player_facts" ("person_id");
--> statement-breakpoint

-- Two rows per round, one from the point of view of each team.
CREATE MATERIALIZED VIEW "cube_facts"."val_round_team_facts" AS
WITH "sides" AS (
  SELECT
    r."id" * 2 + s."slot" AS "team_round_id",
    r."id" AS "round_id",
    r."map_id",
    r."round_number" + 1 AS "round_number",
    s."entrant_id",
    s."opponent_entrant_id",
    CASE WHEN r."atk_entrant_id" = s."entrant_id" THEN 'attack' WHEN r."def_entrant_id" = s."entrant_id" THEN 'defense' END AS "side",
    coalesce(r."winning_entrant_id" = s."entrant_id", false) AS "round_won",
    CASE r."win_type"
      WHEN 'Eliminated' THEN 'elimination'
      WHEN 'Bomb defused' THEN 'defuse'
      WHEN 'Bomb detonated' THEN 'detonate'
      WHEN 'Round timer expired' THEN 'time'
      ELSE lower(r."win_type")
    END AS "win_type",
    nullif(r."plant_site", '') AS "plant_site",
    CASE WHEN coalesce(r."plant_site", '') <> '' THEN r."plant_time_ms" END AS "plant_time_ms"
  FROM "val_map_rounds_raw" r
  JOIN "val_maps" mp ON mp."id" = r."map_id" AND mp."is_completed"
  JOIN "val_matches" m ON m."id" = mp."match_id"
  CROSS JOIN LATERAL (
    VALUES (0, m."entrant_a_id", m."entrant_b_id"), (1, m."entrant_b_id", m."entrant_a_id")
  ) s("slot", "entrant_id", "opponent_entrant_id")
  WHERE s."entrant_id" IS NOT NULL AND s."opponent_entrant_id" IS NOT NULL
),
"scored" AS (
  SELECT
    s.*,
    coalesce(sum(s."round_won"::int) OVER w, 0)::int AS "score_before",
    coalesce(sum((NOT s."round_won")::int) OVER w, 0)::int AS "opponent_score_before",
    lag(s."round_won") OVER (PARTITION BY s."map_id", s."entrant_id" ORDER BY s."round_number") AS "previous_round_won"
  FROM "sides" s
  WINDOW w AS (PARTITION BY s."map_id", s."entrant_id" ORDER BY s."round_number" ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING)
),
"teams" AS (
  SELECT
    "round_id", "entrant_id",
    sum("loadout_value")::int AS "loadout_value",
    sum("economy_spent")::int AS "money_spent",
    count(*) FILTER (WHERE "weapon" = 'Operator')::int AS "operators",
    sum("kills")::int AS "kills",
    sum("deaths")::int AS "deaths",
    max("person_id") FILTER (WHERE "planted") AS "planter_person_id",
    max("person_id") FILTER (WHERE "defused") AS "defuser_person_id",
    max("person_id") FILTER (WHERE "clutch_opponents" IS NOT NULL) AS "clutch_person_id",
    max("clutch_opponents") AS "clutch_opponents"
  FROM "cube_facts"."val_round_player_facts"
  GROUP BY "round_id", "entrant_id"
),
"openings" AS (
  SELECT "round_id", "killer_person_id", "killer_entrant_id", "victim_person_id", "victim_entrant_id", "weapon", "time_ms"
  FROM "cube_facts"."val_kill_facts"
  WHERE "kill_order" = 1
),
"advantages" AS (
  SELECT
    s."round_id", s."entrant_id",
    max(CASE WHEN k."victim_entrant_id" = s."entrant_id"
      THEN k."victim_team_alive" - 1 - k."other_team_alive"
      ELSE k."other_team_alive" - (k."victim_team_alive" - 1) END) AS "best",
    min(CASE WHEN k."victim_entrant_id" = s."entrant_id"
      THEN k."victim_team_alive" - 1 - k."other_team_alive"
      ELSE k."other_team_alive" - (k."victim_team_alive" - 1) END) AS "worst"
  FROM "sides" s
  JOIN "cube_facts"."val_kill_facts" k ON k."round_id" = s."round_id"
  GROUP BY s."round_id", s."entrant_id"
),
"typed" AS (
  SELECT
    s.*,
    s."round_number" IN (1, 13) AS "is_pistol",
    s."round_number" > 24 AS "is_overtime",
    t."loadout_value", t."money_spent", coalesce(t."operators", 0) AS "operators",
    coalesce(t."kills", 0) AS "kills", coalesce(t."deaths", 0) AS "deaths",
    t."planter_person_id", t."defuser_person_id", t."clutch_person_id", t."clutch_opponents",
    -- Same thresholds as the stats engine, on the loadout of the whole team.
    CASE
      WHEN s."round_number" IN (1, 13) THEN 'pistol'
      WHEN t."loadout_value" IS NULL THEN NULL
      WHEN t."loadout_value" <= 5000 THEN 'eco'
      WHEN t."loadout_value" <= 20000 THEN 'force'
      ELSE 'full'
    END AS "buy_type"
  FROM "scored" s
  LEFT JOIN "teams" t ON t."round_id" = s."round_id" AND t."entrant_id" = s."entrant_id"
)
SELECT
  t.*,
  o."buy_type" AS "opponent_buy_type",
  o."loadout_value" AS "opponent_loadout_value",
  o."operators" AS "opponent_operators",
  coalesce(f."killer_entrant_id" = t."entrant_id", false) AS "got_first_blood",
  CASE WHEN f."killer_entrant_id" = t."entrant_id" THEN f."killer_person_id" END AS "first_blood_person_id",
  CASE WHEN f."victim_entrant_id" = t."entrant_id" THEN f."victim_person_id" END AS "first_death_person_id",
  f."weapon" AS "first_blood_weapon",
  f."time_ms" AS "first_blood_time_ms",
  greatest(coalesce(a."best", 0), 0) AS "max_man_advantage",
  greatest(-coalesce(a."worst", 0), 0) AS "max_man_disadvantage"
FROM "typed" t
JOIN "typed" o ON o."round_id" = t."round_id" AND o."entrant_id" = t."opponent_entrant_id"
LEFT JOIN "openings" f ON f."round_id" = t."round_id"
LEFT JOIN "advantages" a ON a."round_id" = t."round_id" AND a."entrant_id" = t."entrant_id";
--> statement-breakpoint
CREATE UNIQUE INDEX "val_round_team_facts_key_idx" ON "cube_facts"."val_round_team_facts" ("round_id", "entrant_id");
--> statement-breakpoint
CREATE INDEX "val_round_team_facts_entrant_idx" ON "cube_facts"."val_round_team_facts" ("entrant_id");
--> statement-breakpoint

-- Public context of a completed map.
CREATE VIEW "cube"."val_map_context" AS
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
JOIN "val_tournaments" t ON t."id" = s."tournament_id" AND t."active" AND NOT t."is_ghost"
WHERE mp."is_completed";
--> statement-breakpoint

CREATE VIEW "cube"."val_entrant_names" AS
SELECT e."id" AS "entrant_id", tm."id" AS "team_id", coalesce(tm."name", e."display_name") AS "team_name"
FROM "val_entrants" e
LEFT JOIN "val_teams" tm ON tm."id" = e."team_id" AND NOT tm."is_ghost";
--> statement-breakpoint

-- One row per team per round.
CREATE VIEW "cube"."val_rounds" AS
SELECT
  f."team_round_id" AS "id",
  f."team_round_id",
  c."map_id", c."match_id", c."tournament_id", c."tournament_name", c."tournament_region", c."tournament_category",
  c."stage_id", c."stage_name", c."played_at", c."patch", c."best_of", c."map_name", c."map_number",
  e."team_id", e."team_name",
  oe."team_id" AS "opponent_id", oe."team_name" AS "opponent_name",
  f."round_number", f."side", f."round_won", f."round_won"::int AS "is_win", f."win_type",
  f."is_pistol", f."is_overtime", f."plant_site",
  f."plant_site" IS NOT NULL AS "is_planted",
  (f."plant_time_ms" / 1000.0)::float8 AS "plant_time_seconds",
  f."score_before", f."opponent_score_before",
  f."score_before" - f."opponent_score_before" AS "score_difference_before",
  f."previous_round_won",
  f."buy_type", f."opponent_buy_type",
  f."loadout_value", f."opponent_loadout_value", f."money_spent",
  f."operators", f."opponent_operators", f."kills", f."deaths",
  f."got_first_blood",
  CASE WHEN fb."is_ghost" THEN NULL ELSE fb."id" END AS "first_blood_player_id",
  fb."handle" AS "first_blood_player_handle",
  CASE WHEN fd."is_ghost" THEN NULL ELSE fd."id" END AS "first_death_player_id",
  fd."handle" AS "first_death_player_handle",
  f."first_blood_weapon",
  (f."first_blood_time_ms" / 1000.0)::float8 AS "first_blood_time_seconds",
  CASE WHEN pl."is_ghost" THEN NULL ELSE pl."id" END AS "planter_id",
  pl."handle" AS "planter_handle",
  CASE WHEN df."is_ghost" THEN NULL ELSE df."id" END AS "defuser_id",
  df."handle" AS "defuser_handle",
  CASE WHEN cp."is_ghost" THEN NULL ELSE cp."id" END AS "clutcher_id",
  cp."handle" AS "clutcher_handle",
  f."clutch_opponents",
  f."max_man_advantage", f."max_man_disadvantage"
FROM "cube_facts"."val_round_team_facts" f
JOIN "cube"."val_map_context" c ON c."map_id" = f."map_id"
JOIN "cube"."val_entrant_names" e ON e."entrant_id" = f."entrant_id"
JOIN "cube"."val_entrant_names" oe ON oe."entrant_id" = f."opponent_entrant_id"
LEFT JOIN "val_people" fb ON fb."id" = f."first_blood_person_id"
LEFT JOIN "val_people" fd ON fd."id" = f."first_death_person_id"
LEFT JOIN "val_people" pl ON pl."id" = f."planter_person_id"
LEFT JOIN "val_people" df ON df."id" = f."defuser_person_id"
LEFT JOIN "val_people" cp ON cp."id" = f."clutch_person_id";
--> statement-breakpoint

-- One row per player per round, with the state of the round of their team.
CREATE VIEW "cube"."val_round_players" AS
SELECT
  f."round_id" * 1000000 + f."person_id" AS "id",
  t."team_round_id",
  c."map_id", c."match_id", c."tournament_id", c."tournament_name", c."tournament_region", c."tournament_category",
  c."stage_id", c."stage_name", c."played_at", c."patch", c."best_of", c."map_name", c."map_number",
  CASE WHEN p."is_ghost" THEN NULL ELSE p."id" END AS "player_id",
  coalesce(p."handle", f."val_name") AS "player_handle",
  p."country_code" AS "player_country_code",
  e."team_id", e."team_name",
  oe."team_id" AS "opponent_id", oe."team_name" AS "opponent_name",
  f."agent_name",
  t."round_number", t."side", t."round_won", t."round_won"::int AS "is_win", t."win_type",
  t."is_pistol", t."is_overtime", t."plant_site",
  t."plant_site" IS NOT NULL AS "is_planted",
  t."score_before", t."opponent_score_before",
  t."score_before" - t."opponent_score_before" AS "score_difference_before",
  t."previous_round_won", t."buy_type", t."opponent_buy_type", t."got_first_blood",
  t."max_man_advantage", t."max_man_disadvantage",
  f."weapon", f."armor", f."loadout_value", f."economy_spent" AS "money_spent", f."economy_remaining" AS "money_remaining",
  f."score" AS "combat_score",
  f."kills", f."deaths", f."assists", f."damage", f."damage_received", f."headshots", f."bodyshots", f."legshots",
  f."is_first_kill", f."is_first_death", f."trade_kills", f."was_traded", f."survived", f."has_kast", f."planted", f."defused",
  f."clutch_opponents",
  CASE WHEN f."clutch_opponents" IS NOT NULL THEN t."round_won" END AS "clutch_won",
  (f."first_kill_time_ms" / 1000.0)::float8 AS "first_kill_time_seconds",
  f."first_kill_weapon",
  (f."death_time_ms" / 1000.0)::float8 AS "death_time_seconds",
  f."death_weapon",
  f."operator_kills", f."outlaw_kills", f."marshal_kills", f."vandal_kills", f."phantom_kills", f."guardian_kills",
  f."bulldog_kills", f."spectre_kills", f."stinger_kills", f."judge_kills", f."bucky_kills", f."odin_kills", f."ares_kills",
  f."sheriff_kills", f."ghost_kills", f."frenzy_kills", f."classic_kills", f."bandit_kills", f."warden_kills", f."shorty_kills", f."melee_kills",
  f."ability_kills", f."ultimate_kills"
FROM "cube_facts"."val_round_player_facts" f
JOIN "cube_facts"."val_round_team_facts" t ON t."round_id" = f."round_id" AND t."entrant_id" = f."entrant_id"
JOIN "cube"."val_map_context" c ON c."map_id" = f."map_id"
JOIN "cube"."val_entrant_names" e ON e."entrant_id" = t."entrant_id"
JOIN "cube"."val_entrant_names" oe ON oe."entrant_id" = t."opponent_entrant_id"
LEFT JOIN "val_people" p ON p."id" = f."person_id";
--> statement-breakpoint

-- One row per kill, the round state being that of the killer's team.
CREATE VIEW "cube"."val_kills" AS
SELECT
  k."kill_id" AS "id",
  t."team_round_id",
  c."map_id", c."match_id", c."tournament_id", c."tournament_name", c."tournament_region", c."tournament_category",
  c."stage_id", c."stage_name", c."played_at", c."patch", c."best_of", c."map_name", c."map_number",
  CASE WHEN kp."is_ghost" THEN NULL ELSE kp."id" END AS "killer_id",
  coalesce(kp."handle", kf."val_name") AS "killer_handle",
  kp."country_code" AS "killer_country_code",
  e."team_id" AS "killer_team_id", e."team_name" AS "killer_team_name",
  k."killer_agent",
  CASE WHEN vp."is_ghost" THEN NULL ELSE vp."id" END AS "victim_id",
  coalesce(vp."handle", vf."val_name") AS "victim_handle",
  vp."country_code" AS "victim_country_code",
  oe."team_id" AS "victim_team_id", oe."team_name" AS "victim_team_name",
  k."victim_agent",
  k."weapon", k."damage_type", k."is_secondary_fire", k."assist_count",
  (k."time_ms" / 1000.0)::float8 AS "time_seconds",
  k."kill_order", k."killer_kill_number",
  k."kill_order" = 1 AS "is_opening",
  k."is_trade", k."is_traded", k."is_after_plant", k."is_teamkill",
  k."other_team_alive" AS "killer_team_alive",
  k."victim_team_alive",
  k."distance_meters"::float8 AS "distance_meters",
  kf."weapon" AS "killer_loadout_weapon",
  vf."weapon" AS "victim_loadout_weapon",
  kf."loadout_value" AS "killer_loadout_value",
  vf."loadout_value" AS "victim_loadout_value",
  t."round_number", t."side", t."round_won", t."round_won"::int AS "is_win", t."win_type",
  t."is_pistol", t."is_overtime", t."plant_site", t."buy_type", t."opponent_buy_type",
  t."score_before", t."opponent_score_before",
  t."score_before" - t."opponent_score_before" AS "score_difference_before"
FROM "cube_facts"."val_kill_facts" k
JOIN "cube_facts"."val_round_team_facts" t ON t."round_id" = k."round_id" AND t."entrant_id" = k."killer_entrant_id"
JOIN "cube"."val_map_context" c ON c."map_id" = k."map_id"
JOIN "cube"."val_entrant_names" e ON e."entrant_id" = t."entrant_id"
JOIN "cube"."val_entrant_names" oe ON oe."entrant_id" = t."opponent_entrant_id"
LEFT JOIN "cube_facts"."val_round_player_facts" kf ON kf."round_id" = k."round_id" AND kf."person_id" = k."killer_person_id"
LEFT JOIN "cube_facts"."val_round_player_facts" vf ON vf."round_id" = k."round_id" AND vf."person_id" = k."victim_person_id"
LEFT JOIN "val_people" kp ON kp."id" = k."killer_person_id"
LEFT JOIN "val_people" vp ON vp."id" = k."victim_person_id";
--> statement-breakpoint

-- One row per attacker and receiver per round.
CREATE VIEW "cube"."val_damages" AS
SELECT
  d."id",
  t."team_round_id",
  c."map_id", c."match_id", c."tournament_id", c."tournament_name", c."tournament_region", c."tournament_category",
  c."stage_id", c."stage_name", c."played_at", c."patch", c."best_of", c."map_name", c."map_number",
  CASE WHEN ap."is_ghost" THEN NULL ELSE ap."id" END AS "player_id",
  coalesce(ap."handle", af."val_name") AS "player_handle",
  e."team_id", e."team_name", af."agent_name",
  CASE WHEN vp."is_ghost" THEN NULL ELSE vp."id" END AS "victim_id",
  coalesce(vp."handle", vf."val_name") AS "victim_handle",
  oe."team_id" AS "opponent_id", oe."team_name" AS "opponent_name", vf."agent_name" AS "victim_agent",
  d."damage", d."headshots", d."bodyshots", d."legshots",
  t."round_number", t."side", t."round_won", t."round_won"::int AS "is_win", t."is_pistol", t."buy_type", t."opponent_buy_type"
FROM "val_map_round_damages_raw" d
JOIN "cube_facts"."val_round_player_facts" af ON af."round_id" = d."map_round_id" AND af."person_id" = d."attacker_person_id"
LEFT JOIN "cube_facts"."val_round_player_facts" vf ON vf."round_id" = d."map_round_id" AND vf."person_id" = d."receiver_person_id"
JOIN "cube_facts"."val_round_team_facts" t ON t."round_id" = d."map_round_id" AND t."entrant_id" = af."entrant_id"
JOIN "cube"."val_map_context" c ON c."map_id" = t."map_id"
JOIN "cube"."val_entrant_names" e ON e."entrant_id" = t."entrant_id"
JOIN "cube"."val_entrant_names" oe ON oe."entrant_id" = t."opponent_entrant_id"
LEFT JOIN "val_people" ap ON ap."id" = d."attacker_person_id"
LEFT JOIN "val_people" vp ON vp."id" = d."receiver_person_id";
--> statement-breakpoint

-- One row per veto step of a completed match.
CREATE VIEW "cube"."val_vetos" AS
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
JOIN "val_tournaments" t ON t."id" = s."tournament_id" AND t."active" AND NOT t."is_ghost"
JOIN "cube"."val_entrant_names" e ON e."entrant_id" = v."entrant_id"
JOIN "cube"."val_entrant_names" oe ON oe."entrant_id" = CASE WHEN v."entrant_id" = m."entrant_a_id" THEN m."entrant_b_id" ELSE m."entrant_a_id" END
LEFT JOIN "cube"."val_entrant_names" side_picker ON side_picker."entrant_id" = v."side_picked_by_entrant_id"
LEFT JOIN LATERAL (
  SELECT mp."team_a_score", mp."team_b_score" FROM "val_maps" mp
  WHERE mp."match_id" = m."id" AND mp."map_name" = v."map_name" AND mp."is_completed"
  ORDER BY mp."order" LIMIT 1
) played ON true;
--> statement-breakpoint

-- Every per map stat: the columns added here go after those of 0104.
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
