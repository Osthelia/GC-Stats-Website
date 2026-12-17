/**
 * GC-Stats - data-explorer nl-entities
 *
 * A model gives names, a filter needs the entity they mean: each name of a
 * question is looked up with the site search. Server only.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { searchGlobal, type SearchResultType } from "@/lib/search";
import type { ExplorerFilter } from "./types";

const NAMED: Record<string, { type: SearchResultType; member: string }> = {
  player_handle: { type: "player", member: "player_id" },
  team_name: { type: "team", member: "team_id" },
  opponent_name: { type: "team", member: "opponent_id" },
  tournament_name: { type: "tournament", member: "tournament_id" },
  killer_handle: { type: "player", member: "killer_id" },
  victim_handle: { type: "player", member: "victim_id" },
  first_blood_player_handle: { type: "player", member: "first_blood_player_id" },
  first_death_player_handle: { type: "player", member: "first_death_player_id" },
  planter_handle: { type: "player", member: "planter_id" },
  defuser_handle: { type: "player", member: "defuser_id" },
  clutcher_handle: { type: "player", member: "clutcher_id" },
  killer_team_name: { type: "team", member: "killer_team_id" },
  victim_team_name: { type: "team", member: "victim_team_id" },
};

export type NameResolution =
  | { ok: true; filters: ExplorerFilter[]; names: string[][] }
  | { ok: false; name: string };

/** `names` holds, for each filter, what to show the user in place of its values. */
export async function resolveNames(filters: ExplorerFilter[]): Promise<NameResolution> {
  const resolved: ExplorerFilter[] = [];
  const names: string[][] = [];
  for (const filter of filters) {
    const target = filter.operator === "equals" || filter.operator === "notEquals" ? NAMED[filter.member] : undefined;
    if (!target) {
      resolved.push(filter);
      names.push(filter.values);
      continue;
    }
    const ids: string[] = [];
    const titles: string[] = [];
    for (const value of filter.values) {
      const results = (await searchGlobal("valorant", value, { perTypeLimit: 10, candidateLimit: 30, fuzzy: false }))[target.type];
      const match = results.find((r) => r.title.toLowerCase() === value.trim().toLowerCase()) ?? results[0];
      if (!match) return { ok: false, name: value };
      ids.push(String(match.id));
      titles.push(match.title);
    }
    resolved.push({ member: target.member, operator: filter.operator, values: ids });
    names.push(titles);
  }
  return { ok: true, filters: resolved, names };
}
