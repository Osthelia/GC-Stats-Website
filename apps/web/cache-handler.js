/**
 * GC-Stats - shared cache tags
 *
 * Next's own cache (per pod), plus one thing shared between the pods: when each
 * tag was last invalidated. Without it `updateTag` / `revalidateTag` only clear
 * the pod that runs them. The cached data itself stays in the pod.
 *
 * Without REDIS_CACHE_URL, or while Redis is unreachable, each pod behaves as
 * with the default handler: the cache never fails a request.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */
import { createRequire } from "node:module";
import { createClient } from "redis";

const require = createRequire(import.meta.url);
const FileSystemCache = require("next/dist/server/lib/incremental-cache/file-system-cache").default;
const { tagsManifest } = require("next/dist/server/lib/incremental-cache/tags-manifest.external");

// Longer than the longest `revalidate` of the app (24 h): older entries are refreshed anyway
const TAG_TTL_SECONDS = 7 * 24 * 3600;
const TIMEOUT_MS = 500;
const TAGS_HEADER = "x-next-cache-tags";

let shared;
function redisStore() {
  const url = process.env.REDIS_CACHE_URL;
  if (!url) return null;
  if (!shared) {
    // No offline queue: while disconnected a command fails at once instead of holding the page
    const client = createClient({ url, disableOfflineQueue: true, socket: { connectTimeout: TIMEOUT_MS } });
    client.on("error", (error) => warn(error));
    client.connect().catch((error) => warn(error));
    const bounded = () => client.withAbortSignal(AbortSignal.timeout(TIMEOUT_MS));
    shared = {
      read: (keys) => bounded().mGet(keys),
      write: (entries) =>
        Promise.all(entries.map(([key, value]) => bounded().set(key, value, { expiration: { type: "EX", value: TAG_TTL_SECONDS } }))),
    };
  }
  return shared;
}

let warnedAt = 0;
function warn(error) {
  if (Date.now() - warnedAt < 60_000) return;
  warnedAt = Date.now();
  console.warn("[cache] shared tags unavailable: %s", error?.message ?? error);
}

const keyOf = (tag) => `gcs:next-tag:${tag}`;
const latest = (a, b) => (a === undefined ? b : b === undefined ? a : Math.max(a, b));

export default class SharedTagsCache extends FileSystemCache {
  constructor(context, store = redisStore()) {
    super(context);
    this.store = store;
  }

  async revalidateTag(tags, durations) {
    await super.revalidateTag(tags, durations);
    const list = [tags].flat();
    if (!this.store || list.length === 0) return;
    try {
      await this.store.write(list.map((tag) => [keyOf(tag), JSON.stringify(tagsManifest.get(tag) ?? {})]));
    } catch (error) {
      warn(error);
    }
  }

  async get(key, context) {
    // Data entries: their tags are known before the read, which checks them
    await this.pull([...(context.tags ?? []), ...(context.softTags ?? [])]);
    const entry = await super.get(key, context);
    // Pages: their tags travel with the entry, Next checks them once it is returned
    const header = entry?.value?.headers?.[TAGS_HEADER];
    if (typeof header === "string") await this.pull(header.split(","));
    return entry;
  }

  // Copies what the other pods invalidated into the manifest Next reads
  async pull(tags) {
    if (!this.store || tags.length === 0) return;
    try {
      const values = await this.store.read(tags.map(keyOf));
      values.forEach((value, i) => {
        if (!value) return;
        const remote = JSON.parse(value);
        const local = tagsManifest.get(tags[i]) ?? {};
        const merged = {};
        for (const field of ["stale", "expired"]) {
          const at = latest(local[field], remote[field]);
          if (at !== undefined) merged[field] = at;
        }
        tagsManifest.set(tags[i], merged);
      });
    } catch (error) {
      warn(error);
    }
  }
}
