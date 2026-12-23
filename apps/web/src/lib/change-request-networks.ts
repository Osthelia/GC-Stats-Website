/**
 * GC-Stats - change-request-networks
 *
 * Compares the networks of a requester's account (sign in providers) with the
 * socials of the edited profile, for the header of the admin change request page.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { discordHref, isDiscordUserId, PERSON_SOCIAL_KEYS, type PersonSocialKey } from "@/lib/person-social-keys";
import type { RequesterNetwork } from "@/lib/admin-change-requests";

/** Auth.js provider id to the matching key of a profile's socials. */
const PROVIDER_SOCIAL_KEY: Record<string, PersonSocialKey> = { discord: "discord", twitch: "twitch", twitter: "twitter" };

export type NetworkKey = PersonSocialKey;

export type HeaderNetwork = {
  key: NetworkKey;
  /** Account handle, or the profile value shown as is. */
  label: string;
  href: string | null;
};

export type NetworkComparison = {
  account: (HeaderNetwork & { matched: boolean })[];
  profile: (HeaderNetwork & { matched: boolean })[];
};

/** Last path segment of a social URL without the leading @, lowercased: the handle compared between account and profile. */
function handleOf(value: string): string {
  const withoutQuery = String(value)
    .trim()
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "");
  const segment = withoutQuery.split("/").pop() ?? "";
  return segment.replace(/^@/, "").toLowerCase();
}

function accountHref(provider: string, network: RequesterNetwork): string | null {
  // Discord and X resolve a profile from the account ID alone, Twitch needs the login.
  if (provider === "discord") return `https://discord.com/users/${network.accountId}`;
  if (provider === "twitter") return network.username ? `https://x.com/${network.username}` : `https://x.com/i/user/${network.accountId}`;
  if (provider === "twitch" && network.username) return `https://twitch.tv/${network.username}`;
  return null;
}

function profileMatches(key: NetworkKey, value: string, network: RequesterNetwork | undefined): boolean {
  if (!network) return false;
  if (key === "discord") return isDiscordUserId(String(value).trim()) && String(value).trim() === network.accountId;
  return Boolean(network.username) && handleOf(value) === network.username!.toLowerCase();
}

export function compareNetworks(accounts: RequesterNetwork[], socials: Record<string, string>): NetworkComparison {
  const accountByKey = new Map<NetworkKey, RequesterNetwork>();
  const account: NetworkComparison["account"] = [];
  const profile: NetworkComparison["profile"] = [];

  for (const network of accounts) {
    const key = PROVIDER_SOCIAL_KEY[network.provider];
    if (!key) continue;
    accountByKey.set(key, network);
    const social = socials[key];
    account.push({
      key,
      label: network.username ? (network.provider === "discord" ? network.username : `@${network.username}`) : network.accountId,
      href: accountHref(network.provider, network),
      matched: social !== undefined && profileMatches(key, social, network),
    });
  }

  for (const [key, raw] of Object.entries(socials)) {
    const value = String(raw ?? "").trim();
    if (!value || !(PERSON_SOCIAL_KEYS as readonly string[]).includes(key)) continue;
    const typedKey = key as NetworkKey;
    profile.push({
      key: typedKey,
      label: typedKey === "discord" ? value : handleOf(value) || value,
      href: typedKey === "discord" ? discordHref(value) : /^https?:\/\//i.test(value) ? value : null,
      matched: profileMatches(typedKey, value, accountByKey.get(typedKey)),
    });
  }

  return { account, profile };
}
