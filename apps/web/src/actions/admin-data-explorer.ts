/**
 * GC-Stats - admin-data-explorer actions
 *
 * Data Explorer access mode, limits and quotas, for staff who manage the API.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { adminDb as db } from "@gc-stats/db/client";
import { siteConfig, PERMISSIONS } from "@gc-stats/db";
import { requireActorPermission } from "@/lib/rbac";
import { diffChanges, logActivity } from "@/lib/activity-log";
import { readExplorerConfig, setCachedExplorerConfig } from "@/lib/data-explorer/config";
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
} from "@/lib/data-explorer/config-shared";

export type ExplorerFieldError = "required" | "invalid" | "outOfRange";
/** Keyed "accessMode", "limits.<tier>.<field>" or "quotas.<tier>". */
export type ExplorerSettingsFieldErrors = Record<string, ExplorerFieldError>;
export type ExplorerSettingsResult = { ok: true } | { ok: false; fieldErrors: ExplorerSettingsFieldErrors };

const record = (value: unknown) => (value && typeof value === "object" ? value : {}) as Record<string, unknown>;

function validateNumber(value: unknown, { min, max }: { min: number; max: number }): ExplorerFieldError | null {
  if (value === null || value === undefined || value === "") return "required";
  if (typeof value !== "number" || !Number.isInteger(value)) return "invalid";
  return value < min || value > max ? "outOfRange" : null;
}

export async function updateExplorerSettings(input: unknown): Promise<ExplorerSettingsResult> {
  const access = await requireActorPermission(PERMISSIONS.apiKeysManage);
  const submitted = record(input);
  const fieldErrors: ExplorerSettingsFieldErrors = {};
  const config: ExplorerConfig = structuredClone(EXPLORER_CONFIG_DEFAULTS);

  const mode = ACCESS_MODES.find((m) => m === submitted.accessMode);
  if (mode) config.accessMode = mode;
  else fieldErrors.accessMode = "invalid";

  for (const tier of RATE_TIERS) {
    for (const field of LIMIT_FIELDS) {
      const value = record(record(submitted.limits)[tier])[field];
      const error = validateNumber(value, LIMIT_BOUNDS[field]);
      if (error) fieldErrors[`limits.${tier}.${field}`] = error;
      else config.limits[tier][field] = value as number;
    }
  }
  for (const tier of QUOTA_TIERS) {
    const value = record(submitted.quotas)[tier];
    const error = validateNumber(value, QUOTA_BOUNDS);
    if (error) fieldErrors[`quotas.${tier}`] = error;
    else config.quotas[tier] = value as number;
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const before = await readExplorerConfig();
  await db
    .insert(siteConfig)
    .values({ key: EXPLORER_CONFIG_KEY, value: config, updatedBy: access.userId })
    .onConflictDoUpdate({ target: siteConfig.key, set: { value: config, updatedAt: new Date(), updatedBy: access.userId } });
  setCachedExplorerConfig(config);

  await logActivity({
    subject: "siteConfig",
    subjectId: EXPLORER_CONFIG_KEY,
    event: "updated",
    description: "Updated the Data Explorer settings",
    actorUserId: access.userId,
    changes: diffChanges(before, config),
  });

  return { ok: true };
}
