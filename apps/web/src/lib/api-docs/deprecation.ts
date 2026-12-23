/**
 * GC-Stats - deprecation
 *
 * An endpoint is deprecated once the same path exists at a higher version, only the latest one is current.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

const VERSION_RE = /\/v(\d+)(?=\/|$)/;

/** Marks in place every operation of `paths` superseded by a higher version, and says which path replaces it. */
export function markDeprecatedPaths(paths: Record<string, object>): void {
  const latest = new Map<string, { version: number; path: string }>();
  const versioned = Object.keys(paths).flatMap((path) => {
    const match = VERSION_RE.exec(path);
    return match ? [{ path, key: path.replace(VERSION_RE, ""), version: Number(match[1]) }] : [];
  });
  for (const { path, key, version } of versioned) {
    if (version > (latest.get(key)?.version ?? 0)) latest.set(key, { version, path });
  }
  for (const { path, key, version } of versioned) {
    const replacement = latest.get(key)!;
    if (version === replacement.version) continue;
    for (const operation of Object.values(paths[path]!) as Record<string, unknown>[]) {
      operation.deprecated = true;
      operation["x-replaced-by"] = replacement.path;
    }
  }
}
