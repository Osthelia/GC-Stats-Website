/**
 * GC-Stats - data-explorer config
 *
 * Data Explorer settings stored in `site_config` (edited from
 * /admin/data-explorer). Read through a short per process cache: every replica
 * picks up a change within CONFIG_CACHE_MS. Server only.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eq } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { siteConfig } from "@gc-stats/db";
import {
  ACCESS_MODES,
  EXPLORER_CONFIG_DEFAULTS,
  EXPLORER_CONFIG_KEY,
  LIMIT_BOUNDS,
  LIMIT_FIELDS,
  QUOTA_BOUNDS,
  QUOTA_TIERS,
  RATE_TIERS,
  type ExplorerConfig,
} from "./config-shared";

const CONFIG_CACHE_MS = 15_000;

declare global {
  var __gcsExplorerConfig: { value: ExplorerConfig; expiresAt: number } | undefined;
}

const record = (value: unknown) => (value && typeof value === "object" ? value : {}) as Record<string, unknown>;

const bounded = (value: unknown, { min, max }: { min: number; max: number }, fallback: number) =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : fallback;

/** Stored JSON merged over the defaults, any invalid field falls back to its default. */
export function parseExplorerConfig(raw: unknown): ExplorerConfig {
  const value = record(raw);
  const config = structuredClone(EXPLORER_CONFIG_DEFAULTS);
  config.accessMode = ACCESS_MODES.find((mode) => mode === value.accessMode) ?? config.accessMode;
  for (const tier of RATE_TIERS) {
    const stored = record(record(value.limits)[tier]);
    for (const field of LIMIT_FIELDS) config.limits[tier][field] = bounded(stored[field], LIMIT_BOUNDS[field], config.limits[tier][field]);
  }
  for (const tier of QUOTA_TIERS) config.quotas[tier] = bounded(record(value.quotas)[tier], QUOTA_BOUNDS, config.quotas[tier]);
  return config;
}

export async function readExplorerConfig(): Promise<ExplorerConfig> {
  const [row] = await db.select({ value: siteConfig.value }).from(siteConfig).where(eq(siteConfig.key, EXPLORER_CONFIG_KEY)).limit(1);
  return parseExplorerConfig(row?.value);
}

export function setCachedExplorerConfig(value: ExplorerConfig): void {
  globalThis.__gcsExplorerConfig = { value, expiresAt: Date.now() + CONFIG_CACHE_MS };
}

export async function getExplorerConfig(): Promise<ExplorerConfig> {
  const cached = globalThis.__gcsExplorerConfig;
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const value = await readExplorerConfig();
  setCachedExplorerConfig(value);
  return value;
}
