/**
 * GC-Stats - cdn
 *
 * Address of the Osthelia CDN, which serves the game art (agents, maps, icons).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */
export const CDN_URL = "https://cdn.osthelia.org";

/** Public address of a CDN file, `key` being its path in the bucket. */
export function cdnUrl(key: string): string {
  return `${CDN_URL}/${key}`;
}
