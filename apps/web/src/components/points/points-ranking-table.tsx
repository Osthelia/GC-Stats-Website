/**
 * GC-Stats - points-ranking-table
 *
 * Ranking of a point type. A click on a team opens the breakdown of its points: per tournament, the result it
 * reached and the matches it won in each stage.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { placementLabel } from "@/lib/placement";
import { ChevronRightIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { slugify } from "@/lib/entity-id";
import { TeamBadge } from "@/components/home/team-badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { PointBreakdownEntry } from "@/lib/point-ranking";

export type PointsTableTournament = {
  id: number;
  /** Abbreviated name, shown in the header and the breakdown. */
  name: string;
  fullName: string;
  isGhost: boolean;
};

export type PointsTableRow = {
  rank: number;
  teamId: number;
  name: string;
  shortName: string | null;
  logoUrl: string | null;
  logoUrlLight: string | null;
  total: number;
  byCategory: Record<string, number>;
  byTournament: Record<number, number>;
  breakdown: PointBreakdownEntry[];
};

function TournamentName({ tournament, className }: { tournament: PointsTableTournament; className?: string }) {
  // A ghost tournament has no page to link to.
  if (tournament.isGhost) return <span title={tournament.fullName}>{tournament.name}</span>;
  return (
    <Link
      href={`/tournaments/${tournament.id}/${slugify(tournament.fullName)}`}
      title={tournament.fullName}
      className={className ?? "transition-colors hover:text-[#e4ae22]"}
    >
      {tournament.name}
    </Link>
  );
}

export function PointsRankingTable({ tournaments, categories, rows }: { tournaments: PointsTableTournament[]; categories: string[]; rows: PointsTableRow[] }) {
  const t = useTranslations("pointsPage");
  const tPlacement = useTranslations("placement");
  const locale = useLocale();
  const [selected, setSelected] = useState<PointsTableRow | null>(null);
  const numberFmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 0, signDisplay: "exceptZero" });
  const totalFmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const dateFmt = new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", year: "numeric" });
  const formatDate = (value: string) => dateFmt.format(new Date(`${value.slice(0, 10)}T00:00:00`));
  const adjustmentsOf = (row: PointsTableRow, category: string) =>
    row.breakdown.filter((entry): entry is Extract<PointBreakdownEntry, { kind: "adjustment" }> => entry.kind === "adjustment" && entry.category === category);

  return (
    <>
      <div className="overflow-x-auto rounded-xl border border-neutral-800" style={{ background: "var(--gcs-surface-2)" }}>
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-neutral-800 font-mono text-[10px] tracking-[0.1em] text-neutral-500 uppercase">
              <th className="w-12 px-4 py-3 font-medium">{t("colRank")}</th>
              <th className="px-2 py-3 font-medium">{t("colTeam")}</th>
              {tournaments.map((tournament) => (
                <th key={tournament.id} className="px-3 py-3 text-center font-medium whitespace-nowrap">
                  <TournamentName tournament={tournament} />
                </th>
              ))}
              {categories.map((category) => (
                <th key={category} className="px-3 py-3 text-center font-medium whitespace-nowrap">
                  {category}
                </th>
              ))}
              <th className="bg-[#e4ae22]/[0.06] px-5 py-3 text-right font-bold text-[#e4ae22]">{t("colTotal")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.teamId}
                onClick={() => setSelected(row)}
                className="cursor-pointer border-b border-neutral-800/60 transition-colors last:border-0 hover:bg-white/[0.04] active:bg-white/[0.07]"
              >
                <td className="px-4 py-3 font-black text-neutral-400">{row.rank}</td>
                <td className="px-2 py-2">
                  <Link href={`/team/${row.teamId}/${slugify(row.name)}`} onClick={(e) => e.stopPropagation()} className="group flex items-center gap-2">
                    <TeamBadge tag={row.shortName ?? row.name} logoUrl={row.logoUrl} logoUrlLight={row.logoUrlLight} size={22} />
                    <span className="truncate text-xs font-bold text-neutral-200 uppercase transition-colors group-hover:text-[#e4ae22]">{row.name}</span>
                  </Link>
                </td>
                {tournaments.map((tournament) => (
                  <td key={tournament.id} className="px-3 py-2 text-center text-neutral-400 tabular-nums">
                    {row.byTournament[tournament.id] !== undefined ? totalFmt.format(row.byTournament[tournament.id]!) : "-"}
                  </td>
                ))}
                {categories.map((category) => {
                  const entries = adjustmentsOf(row, category);
                  if (entries.length === 0) {
                    return (
                      <td key={category} className="px-3 py-2 text-center text-neutral-400 tabular-nums">
                        -
                      </td>
                    );
                  }
                  return (
                    <td key={category} className="px-3 py-2 text-center tabular-nums">
                      <Tooltip>
                        <TooltipTrigger
                          render={<span className="cursor-help text-neutral-300 underline decoration-neutral-600 decoration-dotted underline-offset-4" />}
                        >
                          {numberFmt.format(row.byCategory[category]!)}
                        </TooltipTrigger>
                        <TooltipContent className="flex max-w-xs flex-col gap-1">
                          {entries.map((entry, index) => (
                            <span key={index} className="text-xs">
                              <span className="font-bold tabular-nums">{numberFmt.format(entry.points)}</span> {entry.reason}
                              <span className="opacity-60"> ({formatDate(entry.awardedAt)})</span>
                            </span>
                          ))}
                        </TooltipContent>
                      </Tooltip>
                    </td>
                  );
                })}
                <td className="bg-[#e4ae22]/[0.06] px-5 py-2">
                  <div className="flex items-center justify-end gap-3">
                    <span className={`text-xl leading-none font-black tabular-nums ${row.rank === 1 ? "text-[#e4ae22]" : "text-neutral-50"}`}>
                      {totalFmt.format(row.total)}
                    </span>
                    <button
                      type="button"
                      title={t("breakdownOpen", { team: row.name })}
                      aria-label={t("breakdownOpen", { team: row.name })}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelected(row);
                      }}
                      className="flex h-7 w-7 flex-none cursor-pointer items-center justify-center rounded-lg border border-neutral-800 bg-white/5 text-neutral-400 transition-all duration-200 hover:border-[#5c4c22] hover:text-[#e4ae22] active:scale-[0.92]"
                    >
                      <ChevronRightIcon className="h-4 w-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="sm:max-w-lg">
          {selected && (
            <>
              <DialogHeader className="pr-8">
                <DialogTitle className="flex items-center gap-2.5">
                  <TeamBadge tag={selected.shortName ?? selected.name} logoUrl={selected.logoUrl} logoUrlLight={selected.logoUrlLight} size={28} />
                  <span className="min-w-0 truncate">{selected.name}</span>
                  <span className="ml-auto flex-none text-base font-black text-[#e4ae22] tabular-nums">{totalFmt.format(selected.total)}</span>
                </DialogTitle>
              </DialogHeader>
              <div className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto pr-1">
                {tournaments
                  .filter((tournament) => selected.byTournament[tournament.id] !== undefined)
                  .map((tournament) => (
                    <section key={tournament.id} className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 truncate font-mono text-[11px] font-bold tracking-[0.12em] text-neutral-300 uppercase">
                          <TournamentName tournament={tournament} />
                        </span>
                        <div className="h-px flex-1 bg-neutral-800" />
                        <span className="flex-none font-mono text-[11px] font-bold text-neutral-300 tabular-nums">
                          {totalFmt.format(selected.byTournament[tournament.id]!)}
                        </span>
                      </div>
                      {selected.breakdown
                        .filter(
                          (entry): entry is Exclude<PointBreakdownEntry, { kind: "adjustment" }> =>
                            entry.kind !== "adjustment" && entry.tournamentId === tournament.id,
                        )
                        .map((entry, index) => (
                          <div key={index} className="flex items-center gap-3 rounded-lg border border-neutral-800 bg-white/[0.03] px-3 py-2">
                            <div className="flex min-w-0 flex-1 flex-col">
                              <span className="truncate text-[12px] font-semibold text-neutral-100">
                                {entry.kind === "placement" ? placementLabel(tPlacement, entry.placement, entry.placementTo) : entry.stageName}
                              </span>
                              <span className="truncate font-mono text-[10px] text-neutral-500">
                                {entry.kind === "placement"
                                  ? t("breakdownPlacement")
                                  : t("breakdownMatchWins", { count: entry.wins, points: totalFmt.format(entry.pointsPerWin) })}
                              </span>
                            </div>
                            <span className="flex-none text-sm font-black text-neutral-100 tabular-nums">{numberFmt.format(entry.points)}</span>
                          </div>
                        ))}
                    </section>
                  ))}
                {categories
                  .filter((category) => selected.byCategory[category] !== undefined)
                  .map((category) => (
                    <section key={category} className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 truncate font-mono text-[11px] font-bold tracking-[0.12em] text-neutral-300 uppercase">{category}</span>
                        <div className="h-px flex-1 bg-neutral-800" />
                        <span className="flex-none font-mono text-[11px] font-bold text-neutral-300 tabular-nums">
                          {numberFmt.format(selected.byCategory[category]!)}
                        </span>
                      </div>
                      {adjustmentsOf(selected, category).map((entry, index) => (
                        <div key={index} className="flex items-center gap-3 rounded-lg border border-neutral-800 bg-white/[0.03] px-3 py-2">
                          <div className="flex min-w-0 flex-1 flex-col">
                            <span className="text-[12px] font-semibold break-words text-neutral-100">{entry.reason}</span>
                            <span className="truncate font-mono text-[10px] text-neutral-500">{formatDate(entry.awardedAt)}</span>
                          </div>
                          <span className={`flex-none text-sm font-black tabular-nums ${entry.points < 0 ? "text-red-400" : "text-neutral-100"}`}>
                            {numberFmt.format(entry.points)}
                          </span>
                        </div>
                      ))}
                    </section>
                  ))}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
