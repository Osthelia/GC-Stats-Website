/**
 * GC-Stats - clients
 *
 * Which Riot clients and routing regions a game search goes through.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { SetRiotClient } from "@/lib/map-fetch/set-riot-client";
import type { RiotAccountRegion, RiotRelayRegion } from "@/lib/riot-relay-client";

const ACCOUNT_REGIONS: Record<RiotRelayRegion, RiotAccountRegion> = {
  na: "americas",
  br: "americas",
  latam: "americas",
  eu: "europe",
  ap: "asia",
  kr: "asia",
  esports: "esports",
};

export type SearchTarget = { client: SetRiotClient; matchRegion: RiotRelayRegion; accountRegion: RiotAccountRegion };

/** Both clients while the set has none, else only the one it plays on. */
export function searchTargets(region: RiotRelayRegion, setClient: SetRiotClient | null): SearchTarget[] {
  const esports: SearchTarget = { client: "esports", matchRegion: "esports", accountRegion: "esports" };
  if (region === "esports") return [esports];
  const regional: SearchTarget = { client: "region", matchRegion: region, accountRegion: ACCOUNT_REGIONS[region] };
  if (setClient === "esports") return [esports];
  if (setClient === "region") return [regional];
  return [esports, regional];
}
