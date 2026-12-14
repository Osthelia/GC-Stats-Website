/**
 * GC-Stats - admin-match-list-view
 *
 * Search, column filters, sort and pagination of the matches of one tournament, applied to the matches already loaded by the page.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { AdminMatchListRow } from "@/lib/admin-matches";

export const MATCH_LIST_PAGE_SIZE = 25;
export const MATCH_LIST_SORTS = ["container", "round", "entrantA", "entrantB", "status", "scheduledAt"] as const;
export const MATCH_LIST_FILTER_FIELDS = ["container", "entrantA", "entrantB"] as const;
export const MATCH_LIST_STATUSES = ["pending", "live", "completed"] as const;

export type MatchListSort = (typeof MATCH_LIST_SORTS)[number];
export type MatchListFilter = { field: string; value: string };

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function fieldValue(match: AdminMatchListRow, field: string): string {
  switch (field) {
    case "container":
      return `${match.stageName} ${match.containerName}`;
    case "entrantA":
      return match.entrantAName ?? "";
    case "entrantB":
      return match.entrantBName ?? "";
    default:
      return "";
  }
}

function compare(a: AdminMatchListRow, b: AdminMatchListRow, sort: MatchListSort): number {
  switch (sort) {
    case "container":
      return `${a.stageName} ${a.containerName}`.localeCompare(`${b.stageName} ${b.containerName}`) || a.round - b.round;
    case "round":
      return a.round - b.round;
    case "entrantA":
      return (a.entrantAName ?? "").localeCompare(b.entrantAName ?? "");
    case "entrantB":
      return (a.entrantBName ?? "").localeCompare(b.entrantBName ?? "");
    case "status":
      return a.status.localeCompare(b.status);
    case "scheduledAt":
      return (a.scheduledAt ?? "").localeCompare(b.scheduledAt ?? "");
  }
}

export function viewMatchList(
  matches: AdminMatchListRow[],
  opts: { q: string; status: string; filters: MatchListFilter[]; sort: MatchListSort; direction: "asc" | "desc"; page: number },
): { rows: AdminMatchListRow[]; total: number; totalPages: number; page: number } {
  const q = normalize(opts.q.trim());
  const filtered = matches.filter((m) => {
    if (opts.status && m.status !== opts.status) return false;
    if (q) {
      const haystack = normalize([m.stageName, m.containerName, m.label ?? "", m.entrantAName ?? "", m.entrantBName ?? ""].join(" "));
      if (!haystack.includes(q)) return false;
    }
    return opts.filters.every((f) => normalize(fieldValue(m, f.field)).includes(normalize(f.value)));
  });
  const sign = opts.direction === "asc" ? 1 : -1;
  const sorted = [...filtered].sort((a, b) => compare(a, b, opts.sort) * sign);
  const totalPages = Math.max(1, Math.ceil(sorted.length / MATCH_LIST_PAGE_SIZE));
  const page = Math.min(Math.max(1, opts.page), totalPages);
  return { rows: sorted.slice((page - 1) * MATCH_LIST_PAGE_SIZE, page * MATCH_LIST_PAGE_SIZE), total: sorted.length, totalPages, page };
}
