/**
 * GC-Stats - opendata datasets-meta
 *
 * Client safe description of the OpenData datasets: column keys, value types
 * and links, shared by the API, the explorer table and the admin monitoring.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { GameSlug } from "@gc-stats/db/game";
export const OPENDATA_DATASETS = [
  "tournaments",
  "teams",
  "players",
  "matches",
  "maps",
  "map_players",
  "games",
  "game_players",
  "roster_entries",
  "organizations",
  "point_types",
  "points",
] as const;
export type OpenDataDataset = (typeof OPENDATA_DATASETS)[number];
// Valorant series are made of maps, League series of games.
const GAME_ONLY_DATASETS: Partial<Record<OpenDataDataset, GameSlug>> = { maps: "valorant", map_players: "valorant", games: "lol", game_players: "lol" };

/** Datasets published for a game, in display order. */
export function openDataDatasets(game: GameSlug): OpenDataDataset[] {
  return OPENDATA_DATASETS.filter((dataset) => (GAME_ONLY_DATASETS[dataset] ?? game) === game);
}

export type OpenDataRequestKind = "browse" | "export";
export type OpenDataColumnType =
  "id" | "text" | "longText" | "number" | "decimal" | "date" | "datetime" | "boolean" | "country" | "url" | "socials" | "matchStatus" | "tournamentStatus";
export type OpenDataColumnMeta = {
  key: string;
  type: OpenDataColumnType;
  /** Public page the value links to, using the id held in `linkIdKey` (or the column itself). */
  link?: { path: "/tournaments" | "/team" | "/player" | "/match" | "/organization"; linkIdKey?: string };
  /** Only published for this game, every game when unset. */
  game?: GameSlug;
  /** Shown by default in the explorer, the others are one click away in the column picker. */
  defaultVisible: boolean;
};
export type OpenDataDatasetMeta = {
  key: OpenDataDataset;
  columns: OpenDataColumnMeta[];
  defaultSort: string;
  defaultDirection: "asc" | "desc";
};
const col = (key: string, type: OpenDataColumnType, defaultVisible = true, link?: OpenDataColumnMeta["link"], game?: GameSlug): OpenDataColumnMeta => ({
  key,
  type,
  defaultVisible,
  link,
  game,
});
const OPENDATA_DATASET_META: Record<OpenDataDataset, OpenDataDatasetMeta> = {
  tournaments: {
    key: "tournaments",
    defaultSort: "start_date",
    defaultDirection: "desc",
    columns: [
      col("id", "id", true, { path: "/tournaments" }),
      col("name", "text", true, { path: "/tournaments", linkIdKey: "id" }),
      col("status", "tournamentStatus"),
      col("start_date", "date"),
      col("end_date", "date"),
      col("region", "text"),
      col("category", "text"),
      col("location", "text", false),
      col("prize_pool", "text"),
      col("teams_count", "number"),
      col("organizer_id", "id", false),
      col("organizer_name", "text", false),
      col("liquipedia_link", "url", false),
      col("socials", "socials", false),
    ],
  },
  teams: {
    key: "teams",
    defaultSort: "name",
    defaultDirection: "asc",
    columns: [
      col("id", "id", true, { path: "/team" }),
      col("name", "text", true, { path: "/team", linkIdKey: "id" }),
      col("short_name", "text"),
      col("country_code", "country"),
      col("secondary_country_code", "country", false),
      col("is_active", "boolean"),
      col("players_count", "number"),
      col("matches_count", "number"),
      col("bio", "longText", false),
      col("vlr_id", "number", false, undefined, "valorant"),
      col("liquipedia_link", "url", false),
      col("socials", "socials", false),
    ],
  },
  players: {
    key: "players",
    defaultSort: "handle",
    defaultDirection: "asc",
    columns: [
      col("id", "id", true, { path: "/player" }),
      col("handle", "text", true, { path: "/player", linkIdKey: "id" }),
      col("first_name", "text", false),
      col("last_name", "text", false),
      col("country_code", "country"),
      col("secondary_country_code", "country", false),
      col("is_active", "boolean"),
      col("current_team_id", "id", false, { path: "/team" }),
      col("current_team_name", "text", true, { path: "/team", linkIdKey: "current_team_id" }),
      col("current_role", "text"),
      col("bio", "longText", false),
      col("vlr_id", "number", false, undefined, "valorant"),
      col("liquipedia_link", "url", false),
      col("socials", "socials", false),
    ],
  },
  matches: {
    key: "matches",
    defaultSort: "scheduled_at",
    defaultDirection: "desc",
    columns: [
      col("id", "id", true, { path: "/match" }),
      col("scheduled_at", "datetime"),
      col("status", "matchStatus"),
      col("tournament_id", "id", false, { path: "/tournaments" }),
      col("tournament_name", "text", true, { path: "/tournaments", linkIdKey: "tournament_id" }),
      col("stage_name", "text"),
      col("bracket_name", "text", false),
      col("round", "number", false),
      col("best_of", "number"),
      col("team_a_id", "id", false, { path: "/team" }),
      col("team_a_name", "text", true, { path: "/team", linkIdKey: "team_a_id" }),
      col("score_a", "number"),
      col("score_b", "number"),
      col("team_b_id", "id", false, { path: "/team" }),
      col("team_b_name", "text", true, { path: "/team", linkIdKey: "team_b_id" }),
      col("winner_team_id", "id", false, { path: "/team" }),
      col("is_forfeit", "boolean", false),
      col("patch", "text", false),
    ],
  },
  maps: {
    key: "maps",
    defaultSort: "started_at",
    defaultDirection: "desc",
    columns: [
      col("id", "id"),
      col("match_id", "id", true, { path: "/match" }),
      col("started_at", "datetime"),
      col("tournament_id", "id", false, { path: "/tournaments" }),
      col("tournament_name", "text", true, { path: "/tournaments", linkIdKey: "tournament_id" }),
      col("map_order", "number"),
      col("map_name", "text", true, { path: "/match", linkIdKey: "match_id" }),
      col("is_completed", "boolean"),
      col("team_a_id", "id", false, { path: "/team" }),
      col("team_a_name", "text", true, { path: "/team", linkIdKey: "team_a_id" }),
      col("score_a", "number"),
      col("score_b", "number"),
      col("team_b_id", "id", false, { path: "/team" }),
      col("team_b_name", "text", true, { path: "/team", linkIdKey: "team_b_id" }),
      col("winner_team_id", "id", false, { path: "/team" }),
      col("team_a_atk_rounds_won", "number", false),
      col("team_a_def_rounds_won", "number", false),
      col("team_b_atk_rounds_won", "number", false),
      col("team_b_def_rounds_won", "number", false),
      col("is_forfeit", "boolean", false),
      col("patch", "text", false),
    ],
  },
  map_players: {
    key: "map_players",
    defaultSort: "started_at",
    defaultDirection: "desc",
    columns: [
      col("id", "id", false),
      col("map_id", "id", false),
      col("match_id", "id", false, { path: "/match" }),
      col("started_at", "datetime", false),
      col("tournament_id", "id", false, { path: "/tournaments" }),
      col("tournament_name", "text", false, { path: "/tournaments", linkIdKey: "tournament_id" }),
      col("map_name", "text", true, { path: "/match", linkIdKey: "match_id" }),
      col("player_id", "id", false, { path: "/player" }),
      col("player_handle", "text", true, { path: "/player", linkIdKey: "player_id" }),
      col("team_id", "id", false, { path: "/team" }),
      col("team_name", "text", true, { path: "/team", linkIdKey: "team_id" }),
      col("agent", "text"),
      col("kills", "number"),
      col("deaths", "number"),
      col("assists", "number"),
      col("acs", "number"),
      col("adr", "number"),
      col("kast_percentage", "decimal"),
      col("headshot_percentage", "decimal"),
      col("first_kills", "number"),
      col("first_deaths", "number"),
      col("clutches_won", "number", false),
      col("clutches_played", "number", false),
      col("multikills_2k", "number", false),
      col("multikills_3k", "number", false),
      col("multikills_4k", "number", false),
      col("multikills_5k", "number", false),
      col("trade_kills", "number", false),
      col("traded_deaths", "number", false),
    ],
  },
  games: {
    key: "games",
    defaultSort: "started_at",
    defaultDirection: "desc",
    columns: [
      col("id", "id"),
      col("match_id", "id", true, { path: "/match" }),
      col("started_at", "datetime"),
      col("tournament_id", "id", false, { path: "/tournaments" }),
      col("tournament_name", "text", true, { path: "/tournaments", linkIdKey: "tournament_id" }),
      col("game_order", "number"),
      col("duration_seconds", "number"),
      col("is_completed", "boolean"),
      col("blue_team_id", "id", false, { path: "/team" }),
      col("blue_team_name", "text", true, { path: "/team", linkIdKey: "blue_team_id" }),
      col("blue_kills", "number"),
      col("blue_towers", "number", false),
      col("blue_dragons", "number", false),
      col("blue_barons", "number", false),
      col("blue_gold", "number", false),
      col("red_team_id", "id", false, { path: "/team" }),
      col("red_team_name", "text", true, { path: "/team", linkIdKey: "red_team_id" }),
      col("red_kills", "number"),
      col("red_towers", "number", false),
      col("red_dragons", "number", false),
      col("red_barons", "number", false),
      col("red_gold", "number", false),
      col("winner_team_id", "id", false, { path: "/team" }),
      col("is_forfeit", "boolean", false),
      col("patch", "text", false),
    ],
  },
  game_players: {
    key: "game_players",
    defaultSort: "started_at",
    defaultDirection: "desc",
    columns: [
      col("id", "id", false),
      col("game_id", "id", false),
      col("match_id", "id", false, { path: "/match" }),
      col("started_at", "datetime", false),
      col("tournament_id", "id", false, { path: "/tournaments" }),
      col("tournament_name", "text", true, { path: "/tournaments", linkIdKey: "tournament_id" }),
      col("player_id", "id", false, { path: "/player" }),
      col("player_handle", "text", true, { path: "/player", linkIdKey: "player_id" }),
      col("team_id", "id", false, { path: "/team" }),
      col("team_name", "text", true, { path: "/team", linkIdKey: "team_id" }),
      col("champion", "text"),
      col("role", "text"),
      col("kills", "number"),
      col("deaths", "number"),
      col("assists", "number"),
      col("cs", "number"),
      col("gold", "number"),
      col("damage", "number"),
      col("vision", "number"),
      col("gold_diff_15", "number", false),
      col("xp_diff_15", "number", false),
      col("cs_diff_15", "number", false),
    ],
  },
  roster_entries: {
    key: "roster_entries",
    defaultSort: "start_date",
    defaultDirection: "desc",
    columns: [
      col("id", "id", false),
      col("player_id", "id", false, { path: "/player" }),
      col("player_handle", "text", true, { path: "/player", linkIdKey: "player_id" }),
      col("team_id", "id", false, { path: "/team" }),
      col("team_name", "text", true, { path: "/team", linkIdKey: "team_id" }),
      col("role", "text"),
      col("lanes", "text", true, undefined, "lol"),
      col("start_date", "date"),
      col("end_date", "date"),
      col("has_left", "boolean"),
      col("inactive_since", "date", false),
    ],
  },
  organizations: {
    key: "organizations",
    defaultSort: "name",
    defaultDirection: "asc",
    columns: [
      col("id", "id", true, { path: "/organization" }),
      col("name", "text", true, { path: "/organization", linkIdKey: "id" }),
      col("tags", "text"),
      col("country_code", "country"),
      col("secondary_country_code", "country", false),
      col("tournaments_count", "number"),
      col("bio", "longText", false),
      col("liquipedia_link", "url", false),
      col("socials", "socials", false),
    ],
  },
  point_types: {
    key: "point_types",
    defaultSort: "start_date",
    defaultDirection: "desc",
    columns: [col("id", "id"), col("name", "text"), col("start_date", "date"), col("end_date", "date"), col("tournaments_count", "number")],
  },
  points: {
    key: "points",
    defaultSort: "points",
    defaultDirection: "desc",
    columns: [
      col("id", "id", false),
      col("point_type_id", "id", false),
      col("point_type_name", "text"),
      col("team_id", "id", false, { path: "/team" }),
      col("team_name", "text", true, { path: "/team", linkIdKey: "team_id" }),
      col("kind", "text"),
      col("tournament_id", "id", false, { path: "/tournaments" }),
      col("tournament_name", "text", true, { path: "/tournaments", linkIdKey: "tournament_id" }),
      col("stage_name", "text", false),
      col("placement", "number", false),
      col("wins", "number", false),
      col("category", "text", false),
      col("reason", "longText", false),
      col("awarded_at", "date", false),
      col("points", "number"),
    ],
  },
};

/** Columns of a dataset as published for a game. */
export function openDataMeta(game: GameSlug, dataset: OpenDataDataset): OpenDataDatasetMeta {
  const meta = OPENDATA_DATASET_META[dataset];
  return { ...meta, columns: meta.columns.filter((column) => (column.game ?? game) === game) };
}
export const OPENDATA_PAGE_SIZES = [25, 50, 100] as const;
export const OPENDATA_DEFAULT_PAGE_SIZE = 50;
export const OPENDATA_MAX_QUERY_LENGTH = 100;
/** Column filters travel as `f.<column>=<value>` query params, ANDed together. */
export const OPENDATA_FILTER_PREFIX = "f.";
export const OPENDATA_MAX_FILTERS = 10;
export type OpenDataFilter = { column: string; value: string };
/** Types filtered by an exact value picked from a list, the others match on a typed value. */
export const OPENDATA_LIST_VALUES: Partial<Record<OpenDataColumnType, readonly string[]>> = {
  boolean: ["true", "false"],
  matchStatus: ["pending", "live", "completed"],
  tournamentStatus: ["upcoming", "live", "finished"],
};
/** Integer columns match exactly, text ones on a case and accent insensitive substring. */
export function isIntegerColumnType(type: OpenDataColumnType): boolean {
  return type === "id" || type === "number";
}
/** `date` is YYYY-MM-DD, a filtered export says so in its name. */
export function openDataExportFileName(game: GameSlug, dataset: OpenDataDataset, filtered: boolean, date: string): string {
  return `gcstats-${game}-${dataset}${filtered ? "-filtered" : ""}-${date}.json`;
}

export function isOpenDataDataset(game: GameSlug, value: string): value is OpenDataDataset {
  return (openDataDatasets(game) as string[]).includes(value);
}

export type OpenDataRow = Record<string, unknown>;
export type OpenDataPageResponse = {
  dataset: OpenDataDataset;
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
  sort: string;
  direction: "asc" | "desc";
  q: string;
  filters: OpenDataFilter[];
  generated_at: string;
  data: OpenDataRow[];
};
/** Error codes returned in `{ error }` by the OpenData API, translated by the explorer. */
export type OpenDataErrorCode = "not_found" | "bad_request" | "disabled" | "account_required" | "rate_limited" | "busy" | "internal_error";
