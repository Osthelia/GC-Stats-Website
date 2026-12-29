/**
 * GC-Stats - bracket-viewer-match-list
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { AdminSortableThClient } from "@/components/admin/admin-sortable-th-client";
import { matchStatusBadgeVariant } from "@/lib/status-colors";
import { formatSideScore } from "@/lib/match-score-format";
import { cn } from "@/lib/utils";
import { IMPORT_STATUS_ROW_CLASS } from "@/lib/liquipedia-import-status-types";
import { useBracketViewerMatchAction } from "@/components/admin/bracket-viewer/bracket-viewer-match-action";
import type { PublicBracketMatch } from "@/lib/tournament-bracket-data";
import { useDisplayTimezone } from "@/lib/site-settings";

type SortCol = "round" | "entrantA" | "entrantB" | "status" | "scheduledAt";
type Direction = "asc" | "desc";

const ANY = "any";
const MATCH_STATUSES = ["pending", "live", "completed"] as const;

function compare(a: PublicBracketMatch, b: PublicBracketMatch, col: SortCol): number {
  switch (col) {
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

/**
 * Conventional match list (round/entrants/score/status/date, sortable) for a
 * Swiss or round-robin container — explicit user request (2026-09-14): on
 * the bracket viewer, group containers show ONLY this list, never a
 * standings table or the bracket canvas. Filter is a simple row of controls
 * (status dropdown, team dropdown, round field) rather than the generic
 * column-filter dialog used elsewhere — explicit user request right after:
 * "Le filtre, fais plus simple, dropdown par status, team, champ round".
 * Reuses `admin.tournaments.matches` (same vocabulary as
 * TournamentMatchesPanel) rather than a new namespace.
 */
export function BracketViewerMatchList({ tournamentId, matches }: { tournamentId: number; matches: PublicBracketMatch[] }) {
  const t = useTranslations("admin.tournaments.matches");
  const tEntrants = useTranslations("admin.tournaments.entrants");
  const locale = useLocale();
  const action = useBracketViewerMatchAction();
  const [sort, setSort] = useState<SortCol>("round");
  const [direction, setDirection] = useState<Direction>("asc");
  const [statusFilter, setStatusFilter] = useState("");
  const [teamFilter, setTeamFilter] = useState("");
  const [roundFilter, setRoundFilter] = useState("");

  const timeZone = useDisplayTimezone();
  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone }),
    [locale, timeZone],
  );

  function handleSort(col: SortCol) {
    if (col === sort) setDirection((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(col);
      setDirection("asc");
    }
  }

  const teamOptions = useMemo(() => {
    const names = new Set<string>();
    for (const m of matches) {
      if (m.entrantAName) names.add(m.entrantAName);
      if (m.entrantBName) names.add(m.entrantBName);
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [matches]);

  const rows = useMemo(() => {
    const filtered = matches.filter((m) => {
      if (statusFilter && m.status !== statusFilter) return false;
      if (teamFilter && m.entrantAName !== teamFilter && m.entrantBName !== teamFilter) return false;
      if (roundFilter && String(m.round) !== roundFilter.trim()) return false;
      return true;
    });
    const copy = [...filtered];
    copy.sort((a, b) => compare(a, b, sort) * (direction === "asc" ? 1 : -1));
    return copy;
  }, [matches, statusFilter, teamFilter, roundFilter, sort, direction]);

  if (matches.length === 0) {
    return <p className="rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">{t("listEmpty")}</p>;
  }

  const statusOptions = [{ value: ANY, label: t("filterStatusAny") }, ...MATCH_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))];
  const teamSelectOptions = [{ value: ANY, label: t("filterTeamAny") }, ...teamOptions.map((name) => ({ value: name, label: name }))];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <AdminSelectField
          searchable={false}
          aria-label={t("filterStatusLabel")}
          className="w-40"
          value={statusFilter || ANY}
          options={statusOptions}
          onValueChange={(v) => setStatusFilter(v && v !== ANY ? v : "")}
        />

        <AdminSelectField
          aria-label={t("filterTeamLabel")}
          className="w-48"
          value={teamFilter || ANY}
          options={teamSelectOptions}
          labels={{ search: tEntrants("fieldTeamSearchPlaceholder"), empty: tEntrants("fieldTeamNoResults") }}
          onValueChange={(v) => setTeamFilter(v && v !== ANY ? v : "")}
        />

        <Input
          type="number"
          min={1}
          value={roundFilter}
          onChange={(e) => setRoundFilter(e.target.value)}
          placeholder={t("filterRoundPlaceholder")}
          aria-label={t("columnRound")}
          className="w-28"
        />
      </div>

      <div className="overflow-x-auto rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <AdminSortableThClient col="round" label={t("columnRound")} sort={sort} direction={direction} onSort={handleSort} />
              <AdminSortableThClient col="entrantA" label={t("columnEntrantA")} sort={sort} direction={direction} onSort={handleSort} />
              <AdminSortableThClient col="entrantB" label={t("columnEntrantB")} sort={sort} direction={direction} onSort={handleSort} />
              <TableHead>{t("columnScore")}</TableHead>
              <AdminSortableThClient col="status" label={t("columnStatus")} sort={sort} direction={direction} onSort={handleSort} />
              <AdminSortableThClient col="scheduledAt" label={t("columnScheduledAt")} sort={sort} direction={direction} onSort={handleSort} />
              <TableHead className="text-right" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-6 text-center text-sm text-muted-foreground">
                  {t("listEmpty")}
                </TableCell>
              </TableRow>
            )}
            {rows.map((match) => (
              <TableRow
                key={match.id}
                onClick={action ? () => action.onSelect({ id: match.id, teamA: match.entrantAName, teamB: match.entrantBName }) : undefined}
                className={cn(
                  action
                    ? cn("cursor-pointer transition-colors active:brightness-125", IMPORT_STATUS_ROW_CLASS[action.statuses[match.id] ?? "none"])
                    : "odd:bg-muted/20",
                )}
              >
                <TableCell className="text-sm text-muted-foreground">{match.round}</TableCell>
                <TableCell className="font-medium">{match.entrantAName ?? t("tbdLabel")}</TableCell>
                <TableCell className="font-medium">{match.entrantBName ?? t("tbdLabel")}</TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {match.scoreA !== null && match.scoreB !== null
                    ? `${formatSideScore(match.scoreA, match.entrantAId, match.forfeitWinnerId)} - ${formatSideScore(match.scoreB, match.entrantBId, match.forfeitWinnerId)}`
                    : "–"}
                </TableCell>
                <TableCell>
                  <Badge variant={matchStatusBadgeVariant(match.status)}>{t(`status.${match.status}`)}</Badge>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{match.scheduledAt ? dateFormat.format(new Date(match.scheduledAt)) : "–"}</TableCell>
                <TableCell className="text-right">
                  {action ? (
                    <span className="text-sm text-primary">{t("wikicode.importButton")}</span>
                  ) : (
                    <Link href={`/admin/tournaments/${tournamentId}/matches/${match.id}`} className="text-sm text-primary hover:underline">
                      {t("viewButton")}
                    </Link>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
