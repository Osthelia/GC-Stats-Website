/**
 * GC-Stats - data-explorer types
 *
 * Shapes and limits shared by the Data Explorer query builder and the server.
 * Members are named relative to their view ("total_kills"), so a query can
 * never mix two views. Plain module, safe to import client side.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { ModelProvider } from "./nl-providers";

/** The providers a key can be linked for. Brand names, the same in every language. */
export const MODEL_PROVIDER_NAMES: { id: ModelProvider; name: string }[] = [
  { id: "infomaniak", name: "Infomaniak" },
  { id: "anthropic", name: "Anthropic" },
  { id: "openai", name: "OpenAI" },
  // Shown translated (dataExplorer.keys.customName): it is not a brand.
  { id: "custom", name: "Custom" },
];

/** A custom OpenAI compatible endpoint. */
export type ModelEndpoint = { baseUrl: string; model: string };
export type EndpointError =
  "urlRequired" | "urlTooLong" | "urlInvalid" | "urlNotHttps" | "urlCredentials" | "urlPrivate" | "modelRequired" | "modelFormat" | "modelRefused";

/** The field of the key form an error belongs to. */
export const keyErrorField = (error: string) => (error.startsWith("url") ? "url" : error.startsWith("model") ? "model" : "key");

export const EXPLORER_VIEWS = [
  "player_stats",
  "map_results",
  "match_results",
  "team_rounds",
  "player_rounds",
  "kills",
  "damage",
  "vetos",
  "rosters",
  "points",
] as const;
export type ExplorerViewName = (typeof EXPLORER_VIEWS)[number];

/** Small views: a query on them needs neither a named entity nor a period. */
export const UNSCOPED_VIEWS: readonly string[] = ["rosters", "points"] satisfies ExplorerViewName[];

export type MemberType = "number" | "string" | "time" | "boolean";
export type ExplorerMember = { name: string; type: MemberType; description?: string };
export type ExplorerView = { name: ExplorerViewName; description?: string; measures: ExplorerMember[]; dimensions: ExplorerMember[] };
export type ExplorerSchema = ExplorerView[];

export const FILTER_OPERATORS = {
  string: ["equals", "notEquals", "contains", "notContains", "set", "notSet"],
  number: ["equals", "notEquals", "gt", "gte", "lt", "lte", "set", "notSet"],
  time: ["inDateRange", "set", "notSet"],
  boolean: ["equals", "set", "notSet"],
} as const satisfies Record<MemberType, readonly string[]>;
export type FilterOperator = (typeof FILTER_OPERATORS)[MemberType][number];

export const GRANULARITIES = ["day", "week", "month", "year"] as const;
export type Granularity = (typeof GRANULARITIES)[number];

export const MAX_MEASURES = 15;
export const MAX_DIMENSIONS = 8;
export const MAX_FILTERS = 20;
export const MAX_ORDER = 3;
export const MAX_FILTER_VALUES = 20;
export const MAX_VALUE_LENGTH = 100;
export const MAX_LIMIT = 5000;
export const DEFAULT_LIMIT = 100;
export const MAX_DATE_RANGE_DAYS = 366;

export type ExplorerFilter = { member: string; operator: string; values: string[] };
export type ExplorerQuery = {
  view: string;
  measures: string[];
  dimensions: string[];
  /** Applies to the time dimension when it is grouped by. */
  granularity: string;
  filters: ExplorerFilter[];
  /** Sorts applied in this order. A sort can bear on a sub field of a grouping, see SUB_FIELDS. */
  order: { member: string; direction: "asc" | "desc" }[];
  limit: number;
};

/** Ids never offered as a column: they are filtered through a search picker, or not at all. */
export const ENTITY_FILTERS: Record<string, "player" | "team" | "tournament"> = {
  player_id: "player",
  killer_id: "player",
  victim_id: "player",
  first_blood_player_id: "player",
  first_death_player_id: "player",
  planter_id: "player",
  defuser_id: "player",
  clutcher_id: "player",
  team_id: "team",
  opponent_id: "team",
  killer_team_id: "team",
  victim_team_id: "team",
  tournament_id: "tournament",
};
export const HIDDEN_DIMENSIONS = ["map_id", "match_id", "stage_id", ...Object.keys(ENTITY_FILTERS)];
/**
 * Attributes of a grouping that can be sorted on without changing the rows: each value of the
 * grouping has exactly one of them (a player has one nationality). They are added as columns.
 */
export const SUB_FIELDS: Record<string, string[]> = {
  player_handle: ["player_country_code"],
  killer_handle: ["killer_country_code"],
  victim_handle: ["victim_country_code"],
  tournament_name: ["tournament_region", "tournament_category"],
};

/** Grouped with the name so that two entities sharing a name are not merged. */
export const COMPANION_IDS: Record<string, string> = {
  player_handle: "player_id",
  team_name: "team_id",
  opponent_name: "opponent_id",
  tournament_name: "tournament_id",
  stage_name: "stage_id",
  killer_handle: "killer_id",
  victim_handle: "victim_id",
  first_blood_player_handle: "first_blood_player_id",
  first_death_player_handle: "first_death_player_id",
  planter_handle: "planter_id",
  defuser_handle: "defuser_id",
  clutcher_handle: "clutcher_id",
  killer_team_name: "killer_team_id",
  victim_team_name: "victim_team_id",
};

/** The measures and dimensions that have a label in every locale, under `dataExplorer.members`. */
export const TRANSLATED_MEMBERS: readonly string[] = [
  "tournament_id",
  "team_id",
  "player_id",
  "opponent_id",
  "tournament_name",
  "tournament_region",
  "tournament_category",
  "stage_name",
  "played_at",
  "patch",
  "map_name",
  "player_handle",
  "player_country_code",
  "team_name",
  "opponent_name",
  "agent_name",
  "is_forfeit",
  "best_of",
  "maps_played",
  "maps_won",
  "map_win_rate",
  "matches_played",
  "matches_won",
  "match_win_rate",
  "rounds_played",
  "total_kills",
  "avg_kills",
  "max_kills",
  "total_deaths",
  "avg_deaths",
  "total_assists",
  "avg_assists",
  "kd_ratio",
  "kda_ratio",
  "avg_acs",
  "max_acs",
  "avg_adr",
  "avg_kast_percentage",
  "avg_headshot_percentage",
  "rating",
  "total_first_kills",
  "avg_first_kills",
  "total_first_deaths",
  "avg_first_deaths",
  "total_trade_kills",
  "total_traded_deaths",
  "total_clutches_won",
  "total_clutches_played",
  "clutch_win_rate",
  "total_multikills_2k",
  "total_multikills_3k",
  "total_multikills_4k",
  "total_aces",
  "total_maps_won",
  "total_maps_lost",
  "total_rounds_won",
  "total_rounds_lost",
  "attack_round_win_rate",
  "defense_round_win_rate",
  "rounds",
  "rounds_won",
  "round_win_rate",
  "total_damage",
  "avg_damage",
  "total_headshots",
  "total_bodyshots",
  "total_legshots",
  "headshot_rate",
  "map_number",
  "victim_agent",
  "damage",
  "headshots",
  "bodyshots",
  "legshots",
  "round_number",
  "side",
  "round_won",
  "is_pistol",
  "buy_type",
  "opponent_buy_type",
  "opening_kill_rate",
  "trade_kill_rate",
  "traded_rate",
  "avg_time_seconds",
  "avg_distance_meters",
  "max_distance_meters",
  "killer_country_code",
  "killer_agent",
  "victim_country_code",
  "weapon",
  "damage_type",
  "is_secondary_fire",
  "assist_count",
  "time_seconds",
  "kill_order",
  "killer_kill_number",
  "is_opening",
  "is_trade",
  "is_traded",
  "is_after_plant",
  "is_teamkill",
  "killer_team_alive",
  "victim_team_alive",
  "distance_meters",
  "killer_loadout_weapon",
  "victim_loadout_weapon",
  "killer_loadout_value",
  "victim_loadout_value",
  "win_type",
  "is_overtime",
  "plant_site",
  "score_before",
  "opponent_score_before",
  "score_difference_before",
  "kills_per_round",
  "damage_per_round",
  "survival_rate",
  "kast_rate",
  "total_plants",
  "total_defuses",
  "total_multikill_rounds",
  "total_operator_kills",
  "avg_loadout_value",
  "avg_money_spent",
  "is_planted",
  "previous_round_won",
  "got_first_blood",
  "max_man_advantage",
  "max_man_disadvantage",
  "armor",
  "loadout_value",
  "money_spent",
  "money_remaining",
  "combat_score",
  "kills",
  "deaths",
  "assists",
  "damage_received",
  "is_first_kill",
  "is_first_death",
  "trade_kills",
  "was_traded",
  "survived",
  "has_kast",
  "planted",
  "defused",
  "clutch_opponents",
  "clutch_won",
  "first_kill_time_seconds",
  "first_kill_weapon",
  "death_time_seconds",
  "death_weapon",
  "melee_kills",
  "ability_kills",
  "ultimate_kills",
  "total_fall_deaths",
  "total_ability1_kills",
  "total_ability2_kills",
  "total_grenade_kills",
  "total_ultimate_kills",
  "plant_rate",
  "first_blood_rate",
  "avg_plant_time_seconds",
  "avg_first_blood_time_seconds",
  "plant_time_seconds",
  "opponent_loadout_value",
  "operators",
  "opponent_operators",
  "first_blood_weapon",
  "first_blood_time_seconds",
  "total_vetos",
  "total_picks",
  "total_bans",
  "veto_type",
  "veto_order",
  "picked_side",
  "side_picked_by",
  "victim_id",
  "victim_handle",
  "killer_id",
  "killer_handle",
  "first_blood_player_id",
  "first_blood_player_handle",
  "first_death_player_id",
  "first_death_player_handle",
  "planter_id",
  "planter_handle",
  "defuser_id",
  "defuser_handle",
  "clutcher_id",
  "clutcher_handle",
  "killer_team_id",
  "killer_team_name",
  "victim_team_id",
  "victim_team_name",
  "operator_kills",
  "outlaw_kills",
  "marshal_kills",
  "vandal_kills",
  "phantom_kills",
  "guardian_kills",
  "bulldog_kills",
  "spectre_kills",
  "stinger_kills",
  "judge_kills",
  "bucky_kills",
  "odin_kills",
  "ares_kills",
  "sheriff_kills",
  "ghost_kills",
  "frenzy_kills",
  "classic_kills",
  "bandit_kills",
  "warden_kills",
  "shorty_kills",
  "total_clutches_1v1_won",
  "total_clutches_1v1_played",
  "total_clutches_1v2_won",
  "total_clutches_1v2_played",
  "total_clutches_1v3_won",
  "total_clutches_1v3_played",
  "total_clutches_1v4_won",
  "total_clutches_1v4_played",
  "total_clutches_1v5_won",
  "total_clutches_1v5_played",
  "role",
  "joined_at",
  "left_at",
  "is_current",
  "is_inactive",
  "days_in_team",
  "total_players",
  "total_stints",
  "avg_days_in_team",
  "max_days_in_team",
  "ranking_name",
  "point_source",
  "ranking_category",
  "adjustment_reason",
  "placement",
  "awarded_at",
  "total_points",
  "total_placement_points",
  "total_match_points",
  "total_adjustment_points",
  "best_placement",
];

export type QueryErrorCode =
  | "required"
  | "invalid"
  | "unknownMember"
  | "tooMany"
  | "operator"
  | "valueRequired"
  | "valueTooLong"
  | "number"
  | "date"
  | "dateOrder"
  | "limit"
  | "scope"
  | "duplicate";

/** `field` is "view", "measures", "dimensions", "granularity", "filters", "filters.<index>.<member|operator|values>", "order" or "limit". */
export type QueryError = { field: string; code: QueryErrorCode };

export type ExplorerColumn = { key: string; member: string; type: MemberType; kind: "measure" | "dimension" };
export type ExplorerRow = Record<string, string | number | boolean | null>;

export type ExplorerFailure =
  "signedOut" | "notEnabled" | "sanctioned" | "closed" | "concurrent" | "rateLimited" | "durationLimited" | "overloaded" | "unavailable" | "failed";
export type QuestionFailure =
  | ExplorerFailure
  | "quota"
  | "orgQuota"
  | "payer"
  | "keyUnavailable"
  | "busy"
  | "keyRejected"
  | "orgKeyRejected"
  | "keyExhausted"
  | "orgKeyExhausted"
  | "platformBudget"
  | "model"
  | "unanswerable"
  | "unknownName";

/** Who a question is charged to: the user, or one of their organizations by id. */
export type ExplorerPayer = number | "personal";

/** What answers it for that payer: the questions included by GC Stats, or one of the payer's own keys. */
export type ExplorerKeyChoice = "included" | "infomaniak" | "anthropic" | "openai" | "custom";

/** How a question was understood, shown with its result. */
export type Interpretation = { view: ExplorerViewName; filters: ExplorerFilter[] };

export type QuestionResult =
  | ({ status: "ok"; interpretation: Interpretation; source: "platform" | "organization" | "personal" } & ExplorerData)
  | { status: "invalid"; error: "required" | "tooLong" }
  | { status: "error"; code: QuestionFailure; requestId?: string; name?: string; retryAfter?: number };

export const MAX_QUESTION_LENGTH = 1000;

export type ExplorerData = {
  columns: ExplorerColumn[];
  rows: ExplorerRow[];
  truncated: boolean;
  granularity: Granularity | null;
  /** The validated query that ran, to run it again through the API. */
  query: ExplorerQuery;
};

export type ExplorerResult =
  | ({ status: "ok" } & ExplorerData)
  | { status: "invalid"; errors: QueryError[] }
  | { status: "error"; code: ExplorerFailure; requestId?: string; retryAfter?: number };
