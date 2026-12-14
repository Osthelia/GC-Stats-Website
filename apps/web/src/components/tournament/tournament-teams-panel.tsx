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
import { ENTRANT_PLAYER_ROLES, ENTRANT_ROLES } from "@/lib/roster-roles";
import type { TournamentParticipant } from "@/lib/tournament-page-data";

type RosterPlayer = TournamentParticipant["roster"][number];
type RosterGroup = "players" | "coaching" | "management";

const ROSTER_GROUPS: { key: RosterGroup; color: string }[] = [
  { key: "players", color: "#e4ae22" },
  { key: "coaching", color: "#c084fc" },
  { key: "management", color: "#fb923c" },
];

function rosterGroupOf(role: string): RosterGroup {
  if (ENTRANT_PLAYER_ROLES.includes(role)) return "players";
  return role === "manager" ? "management" : "coaching";
}

/** A person holding several roles of a group is listed once in it, with all of them. */
function groupByPerson(roster: RosterPlayer[]) {
  const byPerson = new Map<number, { player: RosterPlayer; roles: string[] }>();
  for (const player of roster) {
    const entry = byPerson.get(player.personId);
    if (entry) entry.roles.push(player.role);
    else byPerson.set(player.personId, { player, roles: [player.role] });
  }
  return [...byPerson.values()];
}

/** Splits a roster into players, coaching and management, empty groups left out. */
function splitRoster(roster: RosterPlayer[]) {
  const roleOrder: readonly string[] = ENTRANT_ROLES;
  return ROSTER_GROUPS.flatMap(({ key, color }) => {
    const members = roster.filter((p) => rosterGroupOf(p.role) === key);
    // Players keep the server order (starters then lanes), staff is ordered head coach first.
    if (key !== "players") members.sort((a, b) => roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role));
    return members.length > 0 ? [{ key, color, people: groupByPerson(members) }] : [];
  });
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
  groupLabels,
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
  groupLabels: Record<RosterGroup, string>;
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
        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
          {participants.map((p) => {
            const rosterShown = isRosterShown(p.entrantId);
            const hasRoster = p.roster.length > 0;
            const showList = rosterShown && hasRoster;
            const nameClass = "min-w-0 text-[14px] font-bold tracking-tight [overflow-wrap:anywhere] text-neutral-100";
            const name = p.teamId ? (
              <Link
                href={`/team/${p.teamId}/${slugify(p.displayName)}`}
                className={`${nameClass} transition-colors hover:text-[#e4ae22] active:opacity-60`}
              >
                {p.displayName}
              </Link>
            ) : (
              <span className={nameClass}>{p.displayName}</span>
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

                {/* The side padding keeps a long name clear of the qualification icon. */}
                <div className="flex w-full items-center justify-center gap-2 px-5">
                  {showList && <TeamBadge tag={p.shortName ?? "?"} logoUrl={p.logoUrl} logoUrlLight={p.logoUrlLight} size={28} />}
                  {name}
                </div>

                {showList ? (
                  <div className="flex w-full flex-1 flex-col gap-2 text-left">
                    {splitRoster(p.roster).map((group) => (
                      <section key={group.key} className="rounded-lg p-1.5" style={{ background: "var(--gcs-surface-3)" }}>
                        <h3 className="mb-0.5 flex items-center gap-1.5 px-1.5 font-mono text-[9.5px] font-black tracking-[0.12em] text-neutral-400 uppercase">
                          <span className="h-1.5 w-1.5 flex-none rounded-full" style={{ background: group.color }} />
                          {groupLabels[group.key]}
                        </h3>
                        <ul>
                          {group.people.map(({ player, roles }) => {
                            // The "Management" title already says manager.
                            const tags = roles.flatMap((role) => (role === "manager" ? [] : (roleLabels[role] ?? [])));
                            return (
                              <li key={player.personId}>
                                <Link
                                  href={`/player/${player.personId}/${slugify(player.handle)}`}
                                  className="group flex items-center gap-1.5 rounded-md px-1.5 py-1 transition-colors hover:bg-white/5 active:bg-white/10"
                                >
                                  <LaneIcons lanes={player.lanes} size={14} />
                                  <span className="min-w-0 flex-1 text-[13px] leading-snug font-semibold [overflow-wrap:anywhere] text-neutral-100 transition-colors group-hover:text-[#e4ae22]">
                                    {player.handle}
                                  </span>
                                  {tags.length > 0 && (
                                    <span className="flex-none text-[9.5px] font-bold tracking-[0.06em] text-neutral-500 uppercase">{tags.join(" / ")}</span>
                                  )}
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    ))}
                  </div>
                ) : (
                  <div className="flex w-full flex-1 items-center justify-center">
                    {rosterShown ? (
                      <span className="text-[10.5px] text-neutral-500">{noRosterLabel}</span>
                    ) : (
                      <TeamBadge tag={p.shortName ?? "?"} logoUrl={p.logoUrl} logoUrlLight={p.logoUrlLight} size={56} />
                    )}
                  </div>
                )}

                {hasRoster && (
                  <button
                    type="button"
                    onClick={() => toggleCard(p.entrantId)}
                    aria-expanded={rosterShown}
                    className="mt-1 rounded-md border border-neutral-800 bg-white/5 px-2 py-1 text-[10px] font-bold tracking-[0.08em] text-neutral-400 uppercase transition-colors hover:border-[#5c4c22] hover:text-[#e4ae22] active:scale-95"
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
