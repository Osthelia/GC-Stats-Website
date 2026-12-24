/**
 * GC-Stats - identity-resolution
 *
 * Maps Riot puuids to GC-Stats `people` rows for map ingestion: finds already
 * known mappings, flags missing ones for admin input, persists new manual
 * mappings, and infers which Riot team color corresponds to entrant A.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, inArray } from "drizzle-orm";
// adminDb: these reads must see writes made moments earlier.
import { adminDb as db } from "@gc-stats/db/client";
import { gameTables, valPersonEsportsAccounts } from "@gc-stats/db";
import { resolveAgentName, type RiotContent } from "@/lib/riot-content-client";
import type { GameSlug } from "@gc-stats/db/game";
import { ENTRANT_PLAYER_ROLES } from "@/lib/roster-roles";

/** Which Riot client served the game, each one has its own PUUIDs. */
export type RiotIdClient = "live" | "esports";

export interface RiotPlayerRef {
  puuid: string;
  gameName: string;
  tagLine: string;
  teamId: "Red" | "Blue";
  characterId: string;
}

/** Which people already have these puuids on this Riot client. */
export async function findPersonIdsByPuuids(game: GameSlug, puuids: string[], client: RiotIdClient): Promise<Map<string, number>> {
  const { people } = gameTables(game);
  if (puuids.length === 0) return new Map();
  const rows =
    client === "live"
      ? await db.select({ id: people.id, val: people.valId }).from(people).where(inArray(people.valId, puuids))
      : await db
          .select({ id: valPersonEsportsAccounts.personId, val: valPersonEsportsAccounts.puuid })
          .from(valPersonEsportsAccounts)
          .where(inArray(valPersonEsportsAccounts.puuid, puuids));

  const map = new Map<string, number>();
  for (const row of rows) {
    if (row.val) map.set(row.val, row.id);
  }
  return map;
}

export interface MissingPuuidPlayer {
  puuid: string;
  displayName: string;
  agentName: string;
  teamColor: "Red" | "Blue";
}

/** Riot players whose puuid isn't yet mapped to a GC-Stats person, not covered by an already-supplied manual mapping either. */
export function findMissingPuuids(
  players: RiotPlayerRef[],
  known: Map<string, number>,
  manualMapping: Map<string, number>,
  content: RiotContent,
): MissingPuuidPlayer[] {
  const missing: MissingPuuidPlayer[] = [];
  for (const player of players) {
    if (known.has(player.puuid) || manualMapping.has(player.puuid)) continue;
    missing.push({
      puuid: player.puuid,
      displayName: `${player.gameName}#${player.tagLine}`,
      agentName: resolveAgentName(content, player.characterId),
      teamColor: player.teamId,
    });
  }
  return missing;
}

export type PersistPuuidMappingResult = { ok: true } | { ok: false; error: { kind: "puuidConflict" } };

/**
 * Persists an admin-provided puuid -> person mapping. Skips any puuid already
 * claimed by another person (never overwrites an existing link) and reports
 * it as a conflict instead of throwing, including when the pre-check race
 * loses to a concurrent resolution and the unique constraint on the PUUID
 * rejects the write. A person keeps every esports account but a single live one.
 */
export async function persistPuuidMapping(game: GameSlug, mapping: Map<string, number>, client: RiotIdClient): Promise<PersistPuuidMappingResult> {
  const { people, personProfiles } = gameTables(game);
  if (mapping.size === 0) return { ok: true };

  for (const [puuid, personId] of mapping) {
    const [conflict] =
      client === "live"
        ? await db.select({ id: people.id }).from(people).where(eq(people.valId, puuid)).limit(1)
        : await db.select({ id: valPersonEsportsAccounts.personId }).from(valPersonEsportsAccounts).where(eq(valPersonEsportsAccounts.puuid, puuid)).limit(1);
    // Already linked to this very person (a retry after a later step failed): nothing to do.
    if (conflict?.id === personId) continue;
    if (conflict) {
      console.warn("[map-fetch] puuid already mapped to person #%s, skipping mapping to person #%s", conflict.id, personId);
      return { ok: false, error: { kind: "puuidConflict" } };
    }
    try {
      if (client === "live") {
        await db.update(personProfiles).set({ valId: puuid }).where(eq(personProfiles.personId, personId));
      } else {
        await db.insert(valPersonEsportsAccounts).values({ puuid, personId });
      }
    } catch (err) {
      console.warn(
        "[map-fetch] puuid mapping to person #%s failed (likely a concurrent conflict): %s",
        personId,
        err instanceof Error ? err.message : String(err),
      );
      return { ok: false, error: { kind: "puuidConflict" } };
    }
  }
  return { ok: true };
}

export async function getEntrantPersonIds(game: GameSlug, entrantId: number): Promise<Set<number>> {
  const { entrantMembers } = gameTables(game);
  const rows = await db
    .select({ personId: entrantMembers.personId })
    .from(entrantMembers)
    .where(and(eq(entrantMembers.entrantId, entrantId), inArray(entrantMembers.role, ENTRANT_PLAYER_ROLES)));
  return new Set(rows.map((r) => r.personId));
}
