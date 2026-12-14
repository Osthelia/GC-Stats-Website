/**
 * GC-Stats - tournament-teams-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { TeamBadge } from "@/components/home/team-badge";
import { QualificationSourceIcon } from "@/components/tournament/qualification-source-icon";
import { slugify } from "@/lib/entity-id";
import { LaneIcons } from "@/components/match/lol-icon";
import type { TournamentParticipant } from "@/lib/tournament-page-data";

/** A person holding several roles is listed once, with all of them. */
function groupByPerson(roster: TournamentParticipant["roster"]) {
  const byPerson = new Map<number, { player: TournamentParticipant["roster"][number]; roles: string[] }>();
  for (const player of roster) {
    const entry = byPerson.get(player.personId);
    if (entry) entry.roles.push(player.role);
    else byPerson.set(player.personId, { player, roles: [player.role] });
  }
  return [...byPerson.values()];
}

/**
 * "Teams participating" grid, mirroring V1's tournament show page
 * (public/tournament/show.blade.php's `teams_participating` block): one
 * card per entrant, logo by default, roster on toggle — both per-card and
 * via a "show all rosters" master switch. Client component only for that
 * toggle state, everything else stays server-rendered data.
 */
export function TournamentTeamsPanel({
  participants,
  title,
  showAllLabel,
  hideAllLabel,
  showRosterLabel,
  hideRosterLabel,
  noRosterLabel,
  emptyLabel,
  roleLabels,
}: {
  participants: TournamentParticipant[];
  title: string;
  showAllLabel: string;
  hideAllLabel: string;
  showRosterLabel: string;
  hideRosterLabel: string;
  noRosterLabel: string;
  emptyLabel: string;
  /** Short label per role, a role without one (starting player) shows nothing. */
  roleLabels: Record<string, string>;
}) {
  const [showAllRosters, setShowAllRosters] = useState(false);
  const [flipped, setFlipped] = useState<Set<number>>(new Set());

  const toggleCard = (entrantId: number) => {
    setFlipped((prev) => {
      const next = new Set(prev);
      if (next.has(entrantId)) next.delete(entrantId);
      else next.add(entrantId);
      return next;
    });
  };

  const isRosterShown = (entrantId: number) => (showAllRosters ? !flipped.has(entrantId) : flipped.has(entrantId));

  return (
    <div>
      <div className="mb-3 flex items-baseline gap-2.5">
        <h2 className="text-[13px] font-extrabold tracking-[0.13em] text-neutral-50 uppercase">{title}</h2>
        <span className="flex-1" />
        {participants.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setShowAllRosters((v) => !v);
              setFlipped(new Set());
            }}
            className="font-mono text-[11px] text-[#e4ae22] transition-colors hover:underline"
          >
            {showAllRosters ? hideAllLabel : showAllLabel}
          </button>
        )}
      </div>

      {participants.length === 0 ? (
        <p className="text-sm text-neutral-500">{emptyLabel}</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
          {participants.map((p) => {
            const rosterShown = isRosterShown(p.entrantId);
            const hasRoster = p.roster.length > 0;
            const inner = p.teamId ? (
              <Link
                href={`/team/${p.teamId}/${slugify(p.displayName)}`}
                className="max-w-full text-[13px] font-bold tracking-tight [overflow-wrap:anywhere] text-neutral-100 transition-colors hover:text-[#e4ae22]"
              >
                {p.displayName}
              </Link>
            ) : (
              <span className="max-w-full text-[13px] font-bold tracking-tight [overflow-wrap:anywhere] text-neutral-100">{p.displayName}</span>
            );

            return (
              <div
                key={p.entrantId}
                className="relative flex h-full min-w-0 flex-col items-center gap-2 rounded-xl border border-neutral-800 p-3 text-center transition-colors"
                style={{ background: "var(--gcs-surface-2)" }}
              >
                {p.qualificationSource && (
                  <div className="absolute top-2 right-2">
                    <QualificationSourceIcon source={p.qualificationSource} />
                  </div>
                )}
                {inner}

                <div className="flex w-full flex-1 items-center justify-center">
                  {!rosterShown && <TeamBadge tag={p.shortName ?? "?"} logoUrl={p.logoUrl} logoUrlLight={p.logoUrlLight} size={56} />}

                  {rosterShown && hasRoster && (
                    <div className="flex w-full flex-col items-center justify-center gap-1 rounded-lg py-2" style={{ background: "var(--gcs-surface-3)" }}>
                      {groupByPerson(p.roster).map(({ player, roles }) => (
                        <span
                          key={player.personId}
                          className="flex w-full items-center justify-center gap-1 truncate text-[12px] font-semibold leading-tight text-neutral-200"
                        >
                          <LaneIcons lanes={player.lanes} size={14} />
                          <span className="truncate">{player.handle}</span>
                          {roles.some((role) => roleLabels[role]) && (
                            <span className="shrink-0 text-[9.5px] font-bold tracking-[0.06em] text-neutral-500 uppercase">
                              {roles.flatMap((role) => roleLabels[role] ?? []).join(" / ")}
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  )}

                  {rosterShown && !hasRoster && <span className="text-[10.5px] text-neutral-500">{noRosterLabel}</span>}
                </div>

                {hasRoster && (
                  <button
                    type="button"
                    onClick={() => toggleCard(p.entrantId)}
                    className="mt-1 rounded-md border border-neutral-800 bg-white/5 px-2 py-1 text-[10px] font-bold tracking-[0.08em] text-neutral-400 uppercase transition-colors hover:border-[#5c4c22] hover:text-[#e4ae22]"
                  >
                    {rosterShown ? hideRosterLabel : showRosterLabel}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
