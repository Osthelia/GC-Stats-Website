/**
 * GC-Stats - Stale chunk reload
 *
 * A page opened before a deployment asks for files which are gone. Reloading it fetches the new ones, once: a
 * chunk still missing after that is a real error.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

const STORAGE_KEY = "gcs-chunk-reload";
const RETRY_AFTER_MS = 60_000;

export function isChunkLoadError(error: Error): boolean {
  return error.name === "ChunkLoadError" || /Failed to load chunk|Loading (CSS )?chunk \S+ failed/.test(error.message);
}

/** True when the page is being reloaded for a missing chunk. */
export function reloadOnChunkError(error: Error, now = Date.now()): boolean {
  if (!isChunkLoadError(error)) return false;
  try {
    if (now - Number(sessionStorage.getItem(STORAGE_KEY)) < RETRY_AFTER_MS) return false;
    sessionStorage.setItem(STORAGE_KEY, String(now));
  } catch {
    // Without storage, nothing would stop a reload loop.
    return false;
  }
  window.location.reload();
  return true;
}
