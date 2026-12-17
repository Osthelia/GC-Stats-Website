/**
 * GC-Stats - data-explorer config-shared
 *
 * Data Explorer settings shape, defaults and bounds, shared by the server and
 * the admin settings form.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

export const EXPLORER_CONFIG_KEY = "data_explorer";

/** public: anyone. signedIn: any account. invite: granted users and organizations, API partners. closed: staff only. */
export const ACCESS_MODES = ["public", "signedIn", "invite", "closed"] as const;
export type AccessMode = (typeof ACCESS_MODES)[number];

/** api: invited (user or organization) or API partner. staff: may manage the API. */
export const RATE_TIERS = ["anonymous", "user", "api", "staff"] as const;
export type ExplorerTier = (typeof RATE_TIERS)[number];

/** Anonymous visitors cannot ask questions, so they have no included ones. */
export const QUOTA_TIERS = ["user", "api", "staff"] as const;
export type QuotaTier = (typeof QUOTA_TIERS)[number];

export const LIMIT_FIELDS = ["perMinute", "perHour", "secondsPerHour"] as const;
export type LimitField = (typeof LIMIT_FIELDS)[number];
export type TierLimits = Record<LimitField, number>;

export type ExplorerConfig = {
  accessMode: AccessMode;
  limits: Record<ExplorerTier, TierLimits>;
  /** Included questions (paid by the platform) per person and calendar month. */
  quotas: Record<QuotaTier, number>;
};

export const EXPLORER_CONFIG_DEFAULTS: ExplorerConfig = {
  accessMode: "invite",
  limits: {
    anonymous: { perMinute: 3, perHour: 15, secondsPerHour: 30 },
    user: { perMinute: 8, perHour: 30, secondsPerHour: 90 },
    api: { perMinute: 20, perHour: 100, secondsPerHour: 300 },
    staff: { perMinute: 60, perHour: 600, secondsPerHour: 1800 },
  },
  quotas: { user: 0, api: 30, staff: 100 },
};

export const LIMIT_BOUNDS: Record<LimitField, { min: number; max: number }> = {
  perMinute: { min: 1, max: 600 },
  perHour: { min: 1, max: 10_000 },
  secondsPerHour: { min: 1, max: 3600 },
};

export const QUOTA_BOUNDS = { min: 0, max: 100_000 } as const;

export const quotaTier = (tier: ExplorerTier): QuotaTier | null => (tier === "anonymous" ? null : tier);
