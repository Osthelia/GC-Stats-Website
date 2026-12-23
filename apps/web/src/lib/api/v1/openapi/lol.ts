/**
 * GC-Stats - lol
 *
 * Documents the League of Legends endpoints: the ones shared with Valorant reuse its registration, the others are declared here.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { RouteConfig } from "@asteasolutions/zod-to-openapi";
import { z } from "./zod";
import { registry } from "./registry";
import { LOL_ROLES } from "../../lol/params";

/** Latest Valorant paths that LoL also serves, as `version/path`. */
const SHARED_PATHS = [
  "v2/players",
  "v2/players/{id}",
  "v2/players/by-name/{name}",
  "v3/players/{id}/matches",
  "v3/players/by-name/{name}/matches",
  "v2/players/{id}/staff-tournaments",
  "v2/players/by-name/{name}/staff-tournaments",
  "v2/teams",
  "v2/teams/{id}",
  "v2/teams/by-name/{name}",
  "v3/teams/{id}/matches",
  "v3/teams/by-name/{name}/matches",
  "v2/tournaments",
  "v2/tournaments/{id}",
  "v2/tournaments/by-name/{name}",
  "v3/tournaments/{id}/matches",
  "v3/tournaments/by-name/{name}/matches",
  "v3/tournaments/{id}/groups",
  "v3/tournaments/by-name/{name}/groups",
  "v3/matches",
  "v2/organization/{id}",
  "v2/organization/by-name/{name}",
  "v2/news",
  "v2/vods",
  "v2/search",
];

const valorantRoutes = new Map(
  registry.definitions.flatMap((definition) => (definition.type === "route" ? [[definition.route.path, definition.route] as const] : [])),
);

for (const shared of SHARED_PATHS) {
  const route = valorantRoutes.get(`/valorant/${shared}`);
  if (!route) throw new Error(`No Valorant route to share for ${shared}`);
  // The version suffix of a Valorant summary means nothing here, every LoL endpoint starts at v1.
  registry.registerPath({ ...route, path: `/lol/v1/${shared.slice(shared.indexOf("/") + 1)}`, summary: route.summary?.replace(/ \(V\d\)$/, "") });
}

const nullableNumber = z.number().nullable();

const statsShape = {
  games_played: z.number(),
  games_with_stats: z.number(),
  wins: z.number(),
  kills: z.number(),
  deaths: z.number(),
  assists: z.number(),
  kda: nullableNumber,
  kill_participation: nullableNumber,
  cs_per_minute: nullableNumber,
  gold_per_minute: nullableNumber,
  damage_per_minute: nullableNumber,
  vision_per_minute: nullableNumber,
  gold_diff_15: nullableNumber,
  xp_diff_15: nullableNumber,
  cs_diff_15: nullableNumber,
};

const championStats = z.object({ champion_name: z.string(), ...statsShape });
const playerStats = z.object({ person_id: z.number(), handle: z.string().nullable(), ...statsShape });

const statsQuery = z.object({
  from: z.string().optional().openapi({ example: "2026-01-01" }),
  to: z.string().optional().openapi({ example: "2026-12-31" }),
  champion: z.string().optional().openapi({ example: "Ahri" }),
  role: z.enum(LOL_ROLES).optional(),
  patch: z.string().optional(),
});
const playerStatsQuery = statsQuery.extend({ tournament_id: z.number().int().optional() });

const match = z.object({
  id: z.number(),
  tournament_id: z.number(),
  scheduled_at: z.string().nullable(),
  status: z.string(),
  best_of: nullableNumber,
  patch: z.string().nullable(),
  round_name: z.string().nullable(),
  team_a: z.object({ team: z.object({ id: z.number(), name: z.string() }), score: nullableNumber }).nullable(),
  team_b: z.object({ team: z.object({ id: z.number(), name: z.string() }), score: nullableNumber }).nullable(),
  games: z.array(
    z.object({
      id: z.number(),
      order: z.number(),
      is_completed: z.boolean(),
      is_forfeit: z.boolean(),
      duration_seconds: nullableNumber,
      winner_team_id: nullableNumber,
      teams: z.array(
        z.object({
          team_id: nullableNumber,
          side: z.enum(["blue", "red"]),
          kills: z.number(),
          gold: z.number(),
          towers: z.number(),
          inhibitors: z.number(),
          dragons: z.number(),
          dragon_types: z.array(z.string().nullable()),
          barons: z.number(),
          heralds: z.number(),
          grubs: z.number(),
        }),
      ),
      draft: z.array(z.object({ step: z.number(), type: z.enum(["ban", "pick"]), side: z.enum(["blue", "red"]), champion_name: z.string() })),
      players: z.array(
        z.object({
          person_id: nullableNumber,
          handle: z.string(),
          team_id: nullableNumber,
          champion_name: z.string().nullable(),
          role: z.string().nullable(),
          has_stats: z.boolean(),
          kills: z.number(),
          deaths: z.number(),
          assists: z.number(),
          kill_participation: z.number(),
          cs_per_minute: nullableNumber,
          gold_per_minute: nullableNumber,
          items: z.array(z.string()),
          summoner_spells: z.array(z.string()),
          keystone: z.string().nullable(),
          secondary_tree: z.string().nullable(),
        }),
      ),
    }),
  ),
});

/** Declares one LoL only route, with the error answers of an existing route that has a path id. */
function register(path: string, summary: string, tag: string, request: RouteConfig["request"], schema: z.ZodTypeAny, description: string) {
  const template = valorantRoutes.get("/valorant/v2/players/{id}/stats")!;
  registry.registerPath({
    ...template,
    path: `/lol/v1/${path}`,
    summary,
    description: undefined,
    tags: [tag],
    request,
    responses: { ...template.responses, 200: { description, content: { "application/json": { schema } } } },
  });
}

const id = z.object({ id: z.number().int().positive().openapi({ example: 1 }) });
const name = z.object({ name: z.string().openapi({ example: "Name" }) });

register("matches/{id}", "Get a match with its games", "Matches", { params: id }, match, "The match, every game of the series with draft and scoreboard.");
register(
  "players/{id}/stats",
  "Get a player's stats per champion",
  "Players",
  { params: id, query: playerStatsQuery },
  z.array(championStats),
  "One entry per champion played.",
);
register(
  "players/by-name/{name}/stats",
  "Get a player's stats per champion, by handle",
  "Players",
  { params: name, query: playerStatsQuery },
  z.array(championStats),
  "One entry per champion played.",
);
register(
  "tournaments/{id}/stats",
  "Get a tournament's player stats",
  "Tournaments",
  { params: id, query: statsQuery },
  z.array(playerStats),
  "One entry per player.",
);
register(
  "tournaments/by-name/{name}/stats",
  "Get a tournament's player stats, by name",
  "Tournaments",
  { params: name, query: statsQuery },
  z.array(playerStats),
  "One entry per player.",
);
