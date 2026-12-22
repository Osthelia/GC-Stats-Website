/**
 * GC-Stats - osthelia-migration/mapping
 *
 * How GC-Stats account and organization rows map to Osthelia ID rows, and the
 * checks that decide whether a row can move at all. Pure functions, no
 * database access, shared by the export and the verification.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */
import { USER_SOCIAL_KEYS } from "@/lib/user-profile-validation";
import { ORGANIZATION_SOCIAL_KEYS } from "@/lib/organization-profile-validation";

/** Social logins Osthelia ID knows. Their `accounts` rows move as linked accounts. */
export const SOCIAL_PROVIDERS = ["discord", "twitch", "twitter"] as const;
export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number];
export const isSocialProvider = (provider: string): provider is SocialProvider => (SOCIAL_PROVIDERS as readonly string[]).includes(provider);

/** Logins that existed in GC-Stats' database but have no counterpart in Osthelia ID: left out, with a warning. */
export const SKIPPED_PROVIDERS = ["logto"] as const;
export const isSkippedProvider = (provider: string) => (SKIPPED_PROVIDERS as readonly string[]).includes(provider);

/** Osthelia ID needs a name: GC-Stats' name, else the username. Undefined when there is neither. */
export function ostheliaName(user: { name: string | null; username: string | null }): string | undefined {
  if (user.name?.trim()) return user.name;
  if (user.username?.trim()) return user.username;
  return undefined;
}

/** `users.pronouns`: 0 = she/her, 1 = he/him, 2 = they/them (the column default), null = not set. */
const PRONOUNS: Record<number, string> = { 0: "she/her", 1: "he/him", 2: "they/them" };

/** Osthelia ID's pronouns are free text; "not set" stays empty (null), like a new Osthelia account. */
export function pronounsText(value: number | null): string | null | undefined {
  if (value === null) return null;
  return PRONOUNS[value];
}

export type SocialLink = { platform: string; handle: string };

/**
 * GC-Stats keeps socials as one JSON object per account or organization (`{ twitter: url, … }`); Osthelia ID keeps
 * one row per link, in order. The order is the one GC-Stats' forms use; keys outside it follow alphabetically.
 * Values move unchanged. Returns the keys whose value isn't a usable string.
 */
export function splitSocials(socials: unknown, order: readonly string[]): { links: SocialLink[]; invalidKeys: string[] } {
  const links: SocialLink[] = [];
  const invalidKeys: string[] = [];
  if (socials === null || socials === undefined) return { links, invalidKeys };
  if (typeof socials !== "object" || Array.isArray(socials)) return { links, invalidKeys: ["(not an object)"] };
  const entries = Object.entries(socials as Record<string, unknown>);
  const rank = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
  entries.sort(([a], [b]) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
  for (const [platform, value] of entries) {
    if (typeof value !== "string") {
      invalidKeys.push(platform);
      continue;
    }
    const handle = value.trim();
    if (handle) links.push({ platform, handle });
  }
  return { links, invalidKeys };
}

export const splitUserSocials = (socials: unknown) => splitSocials(socials, USER_SOCIAL_KEYS);
export const splitOrganizationSocials = (socials: unknown) => splitSocials(socials, ORGANIZATION_SOCIAL_KEYS);

/** Osthelia ID's username rules (its username plugin), the same as GC-Stats' profile form. */
export const isValidOstheliaUsername = (username: string) => /^[a-zA-Z0-9_-]{3,32}$/.test(username);

/** Limits of Osthelia ID's account API for socials. Longer values are stored, but can't be saved again unchanged. */
export const SOCIAL_LIMITS = { handle: 256, platform: 32, count: 20 } as const;

/** TOTP secrets are base32, as otplib generates them. */
export const isBase32Secret = (secret: string) => /^[A-Z2-7]+=*$/i.test(secret);

export function parseRecoveryCodes(json: string): string[] | undefined {
  try {
    const codes: unknown = JSON.parse(json);
    return Array.isArray(codes) && codes.every((code) => typeof code === "string") ? codes : undefined;
  } catch {
    return undefined;
  }
}
