/**
 * GC-Stats - sync-open-coverage
 *
 * Scheduled job: reads again the snapshots of the links a tournament site said changed.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { refreshStaleLinks } from "@/lib/open-coverage/sync";

export function syncOpenCoverage(): Promise<string> {
  return refreshStaleLinks();
}
