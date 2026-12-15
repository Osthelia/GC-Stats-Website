/**
 * GC-Stats - refresh-explorer-facts
 *
 * Scheduled jobs: refresh the round and kill facts read by the Data Explorer
 * (materialized views of the "cube_facts" schema).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { sql } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";

/** A refetched map gets new round ids, a removed one changes the count. */
async function factsAreStale(): Promise<boolean> {
  const result = await db.execute(sql`
    select (source.rounds, source.last_round) is distinct from (facts.rounds, facts.last_round) as stale
    from (
      select count(*) as rounds, max(r.id) as last_round
      from val_map_rounds_raw r
      join val_maps mp on mp.id = r.map_id and mp.is_completed
      join val_matches m on m.id = mp.match_id and m.entrant_a_id is not null and m.entrant_b_id is not null
    ) source,
    (select count(distinct round_id) as rounds, max(round_id) as last_round from cube_facts.val_round_team_facts) facts
  `);
  return Boolean(result.rows[0]?.stale);
}

/** In this order: each view reads the previous ones. Concurrent refreshes never block the readers. */
async function refresh() {
  await db.execute(sql`refresh materialized view concurrently cube_facts.val_kill_facts`);
  await db.execute(sql`refresh materialized view concurrently cube_facts.val_round_player_facts`);
  await db.execute(sql`refresh materialized view concurrently cube_facts.val_round_team_facts`);
}

export async function refreshExplorerFacts(): Promise<string> {
  if (!(await factsAreStale())) return "no change in Data Explorer facts";
  await refresh();
  return "refreshed Data Explorer facts";
}

/** Nightly, for what the staleness check does not see: merged players, corrected data. */
export async function rebuildExplorerFacts(): Promise<string> {
  await refresh();
  return "rebuilt Data Explorer facts";
}
