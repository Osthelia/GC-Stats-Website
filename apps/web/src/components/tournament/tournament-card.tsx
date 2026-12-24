/**
 * GC-Stats - tournament-card
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { Link } from "@/i18n/navigation";
import { TournamentBadge } from "@/components/tournament/tournament-badge";
import { normalizeRegion, REGIONS } from "@/lib/tournament-regions";
import { RED, tint } from "@/lib/theme-colors";
import { slugify } from "@/lib/entity-id";
import { formatTournamentDates } from "@/lib/tournament-dates";
import type { TournamentListRow } from "@/lib/tournament-list-data";
import type { GameSlug } from "@gc-stats/db/game";

/**
 * Public tournaments list card, three levels: identity (logo, name, status),
 * context (region and category) and a single footer line (dates, teams, prize pool).
 * Finished tournaments are slightly muted so live ones stand out.
 */
export function TournamentCard({
  tournament,
  game,
  locale,
  labels,
}: {
  tournament: TournamentListRow;
  game: GameSlug;
  locale: string;
  labels: { live: string; upcoming: string; teams: string; unknownDates: string };
}) {
  const region = REGIONS[normalizeRegion(tournament.region)];
  const isLive = tournament.status === "live";
  const isUpcoming = tournament.status === "upcoming";
  const isFinished = !isLive && !isUpcoming;

  return (
    <Link
      href={`/tournaments/${tournament.id}/${slugify(tournament.name)}`}
      className={`flex flex-col gap-3 rounded-xl border bg-[var(--gcs-surface-3)] p-4 transition-all hover:border-neutral-600 hover:bg-[var(--gcs-hover)] active:scale-[0.99] ${
        isLive ? "border-[#ff4655]/40" : "border-neutral-800/70"
      } ${isFinished ? "opacity-80 hover:opacity-100" : ""}`}
    >
      <div className="flex items-start gap-3">
        <TournamentBadge name={tournament.name} logoUrl={tournament.logoUrl} logoUrlLight={tournament.logoUrlLight} size={40} bare game={game} />
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 text-[15px] leading-snug font-bold tracking-tight break-words text-neutral-50">{tournament.name}</h2>
          <div className="mt-1 flex items-center gap-1.5 text-[11.5px] text-neutral-500">
            <span className="h-2 w-2 flex-none rounded-full" style={{ background: region.color }} />
            <span className="flex-none font-semibold text-neutral-300" title={region.label}>
              {region.short}
            </span>
            {tournament.category && (
              <>
                <span className="h-[3px] w-[3px] flex-none rounded-full bg-neutral-700" />
                <span className="truncate">{tournament.category}</span>
              </>
            )}
          </div>
        </div>
        {isLive && (
          <span className="flex flex-none items-center gap-1.5 self-start rounded-md px-1.5 py-0.5" style={{ background: tint(RED, 0.16) }}>
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75" style={{ background: RED }} />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ background: RED }} />
            </span>
            <span className="text-[10px] font-black tracking-wide" style={{ color: RED }}>
              {labels.live}
            </span>
          </span>
        )}
        {isUpcoming && (
          <span className="flex-none self-start rounded-md bg-neutral-800/80 px-1.5 py-0.5 text-[10px] font-black tracking-wide text-[#e4ae22]">
            {labels.upcoming}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-neutral-800/70 pt-3 text-[11.5px] text-neutral-500">
        <span className="font-mono">
          {formatTournamentDates(locale, tournament.startDate, tournament.endDate, {
            unknownLabel: labels.unknownDates,
            dayFormat: { day: "numeric", month: "short" },
            separator: " - ",
          })}
        </span>
        <span className="flex min-w-0 flex-none items-center gap-2.5">
          <span>{labels.teams}</span>
          {tournament.prizePool && <span className="truncate text-neutral-400">{tournament.prizePool}</span>}
        </span>
      </div>
    </Link>
  );
}
