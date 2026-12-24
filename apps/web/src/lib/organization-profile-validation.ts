/**
 * GC-Stats - organization-profile-validation
 *
 * Field-shape validation for an organization's profile form, shared between
 * admin and /dashboard editors since both edit the same fields under
 * different permission systems. Slug uniqueness stays with each caller.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { isGameSlug, type GameSlug } from "@gc-stats/db/game";
import { isValidCountryCode } from "@/lib/countries";
import { ORGANIZATION_TAGS } from "@/lib/organization-tags";

// Shared between admin (actions/admin-organizations.ts) and /dashboard
// (actions/dashboard-organizations.ts): both edit the exact same
// `organizations` row/fields, just gated by a different permission system —
// duplicating this validation would let the two drift out of sync.
export const ORGANIZATION_SOCIAL_KEYS = ["twitter", "twitch", "instagram", "youtube", "tiktok", "discord", "website"] as const;

// Osthelia ID's limit on a social link.
export const SOCIAL_HANDLE_MAX = 256;

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export type OrganizationProfileInput = {
  name: string;
  slug: string;
  countryCode: string;
  secondaryCountryCode: string;
  bio: string;
  liquipediaLink: string;
  socials: Partial<Record<(typeof ORGANIZATION_SOCIAL_KEYS)[number], string>>;
  tags: string[];
};

export type OrganizationProfileField = "name" | "slug" | "countryCode" | "secondaryCountryCode" | "bio" | "liquipediaLink" | "tags";
export type OrganizationProfileFieldErrors = Partial<Record<OrganizationProfileField, string>> & {
  socials?: Partial<Record<(typeof ORGANIZATION_SOCIAL_KEYS)[number], string>>;
};

export type ValidatedOrganizationProfile = {
  fieldErrors: OrganizationProfileFieldErrors;
  name: string;
  slug: string;
  countryCode: string;
  secondaryCountryCode: string;
  bio: string;
  liquipediaLink: string;
  socials: Record<string, string>;
  tags: string[];
};

/**
 * Field-shape validation only — slug-uniqueness (needs a DB lookup scoped to the organization being edited) stays with each caller.
 * A link over the limit that is already saved (`storedSocials`) is accepted as long as it isn't changed.
 */
export function validateOrganizationProfileInput(input: OrganizationProfileInput, storedSocials?: unknown): ValidatedOrganizationProfile {
  const fieldErrors: OrganizationProfileFieldErrors = {};

  const name = input.name.trim();
  const slug = input.slug.trim().toLowerCase();
  const countryCode = input.countryCode.trim();
  const secondaryCountryCode = input.secondaryCountryCode.trim();
  const bio = input.bio.trim();
  const liquipediaLink = input.liquipediaLink.trim();

  if (!name) fieldErrors.name = "required";
  else if (name.length > 255) fieldErrors.name = "tooLong";

  if (!slug) fieldErrors.slug = "required";
  else if (slug.length > 100) fieldErrors.slug = "tooLong";
  else if (!SLUG_RE.test(slug)) fieldErrors.slug = "invalid";

  if (countryCode && !isValidCountryCode(countryCode)) fieldErrors.countryCode = "invalid";
  if (secondaryCountryCode && !isValidCountryCode(secondaryCountryCode)) fieldErrors.secondaryCountryCode = "invalid";

  if (bio.length > 2000) fieldErrors.bio = "tooLong";

  if (liquipediaLink.length > 2000) fieldErrors.liquipediaLink = "tooLong";
  else if (liquipediaLink && !isValidUrl(liquipediaLink)) fieldErrors.liquipediaLink = "invalid";

  const tags = [...new Set(input.tags)];
  if (tags.some((tag) => !(ORGANIZATION_TAGS as readonly string[]).includes(tag))) fieldErrors.tags = "invalid";

  const socials: Record<string, string> = {};
  const socialErrors: Partial<Record<(typeof ORGANIZATION_SOCIAL_KEYS)[number], string>> = {};
  const stored = (storedSocials ?? {}) as Record<string, string>;
  for (const key of ORGANIZATION_SOCIAL_KEYS) {
    const value = input.socials[key]?.trim();
    if (!value) continue;
    if (value.length > SOCIAL_HANDLE_MAX && value !== stored[key]?.trim()) socialErrors[key] = "tooLong";
    else if (!isValidUrl(value)) socialErrors[key] = "invalid";
    else socials[key] = value;
  }
  if (Object.keys(socialErrors).length > 0) fieldErrors.socials = socialErrors;

  return { fieldErrors, name, slug, countryCode, secondaryCountryCode, bio, liquipediaLink, socials, tags };
}

/** Games an organization is listed on: at least one, only known games. Admin only, the /dashboard editor does not change it. */
export function validateOrganizationGames(input: string[]): { games: GameSlug[]; error?: "required" | "invalid" } {
  const games = [...new Set(input)];
  if (games.length === 0) return { games: [], error: "required" };
  if (!games.every((game) => isGameSlug(game))) return { games: [], error: "invalid" };
  return { games: games as GameSlug[] };
}
