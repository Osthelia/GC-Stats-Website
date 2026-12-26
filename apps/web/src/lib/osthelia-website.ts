/**
 * GC-Stats - osthelia-website
 *
 * Team and finance ledger of the association, read from the Osthelia website,
 * which is the only place where they are edited.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import "server-only";

/** Public address, for the links sent to visitors. */
const OSTHELIA_WEBSITE_URL = "https://osthelia.org";

export const TEAM_CATEGORIES = ["executive", "tech", "communication", "design", "esport"] as const;

export type OstheliaTeamMember = {
  id: string;
  name: string;
  picture: string | null;
  bio: string | null;
  category: string;
  roles: string[];
  /** Role names in the requested language, following the pronouns of the member. */
  roleLabels: string[];
  socials: { platform: string; label: string; href: string | null; handle: string }[];
};

export type OstheliaFinanceEntry = {
  /** ISO date (YYYY-MM-DD). */
  date: string;
  type: "income" | "expense";
  category: string;
  label: string;
  description?: string;
  /** Amount in euros, always positive. */
  amount: number;
  counterparty?: string;
  sourceUrl?: string;
  receiptUrl?: string;
  /** Paid from a prepaid balance: listed but not counted in the totals. */
  paidFromBalance?: boolean;
};

const absoluteUrl = (path: string) => new URL(path, OSTHELIA_WEBSITE_URL).href;

/** Null when the Osthelia website cannot answer. */
async function readList<T>(path: string): Promise<T[] | null> {
  try {
    const response = await fetch(new URL(path, process.env.OSTHELIA_API_URL || OSTHELIA_WEBSITE_URL), {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`Status ${response.status}`);
    const body: unknown = await response.json();
    if (!Array.isArray(body)) throw new Error("Unexpected response");
    return body as T[];
  } catch (error) {
    console.error("[osthelia-website] could not read %s", path, error);
    return null;
  }
}

/** Members in display order, grouped by category. */
export async function getOstheliaTeam(locale = "en"): Promise<OstheliaTeamMember[] | null> {
  const members = await readList<OstheliaTeamMember>(`/api/team?locale=${encodeURIComponent(locale)}`);
  return members && members.map((member) => ({ ...member, picture: member.picture && absoluteUrl(member.picture) }));
}

/** Full ledger, oldest first. */
export async function getOstheliaFinanceEntries(): Promise<OstheliaFinanceEntry[] | null> {
  const entries = await readList<OstheliaFinanceEntry>("/api/finance");
  return entries && entries.map((entry) => (entry.receiptUrl ? { ...entry, receiptUrl: absoluteUrl(entry.receiptUrl) } : entry));
}
