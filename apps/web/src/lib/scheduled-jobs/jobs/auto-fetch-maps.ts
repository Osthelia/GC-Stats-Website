/**
 * GC-Stats - auto-fetch-maps
 *
 * Scheduled job: imports the Riot games of the Valorant matches being played.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { runAutoFetch } from "@/lib/auto-fetch/run";

export function autoFetchMaps(): Promise<string> {
  return runAutoFetch();
}
