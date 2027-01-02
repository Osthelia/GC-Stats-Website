/**
 * GC-Stats - roster-roles
 *
 * Roster role list, mirroring V1 RosterService::ROLES base list (without the
 * '-inactive' suffixed variants, replaced by the real
 * roster_memberships.inactive_since column instead). Also derives a role
 * group and its card accent colors for the admin roster UI.
 *
 * Plain module on purpose: a "use server" file (actions/admin-teams.ts) can
 * only export async functions, Next replaces every other export with a
 * server-reference proxy, so a client component importing a const array from
 * there gets a non-array at runtime (`ROSTER_ROLES.map is not a function`).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */
import { gameHasIgl, type GameSlug } from "@gc-stats/db/game";
import { areLanes, type LeagueRole } from "@gc-stats/lol-stats-engine/lanes";

export const ROSTER_ROLES = ["player", "player-igl", "sub", "coach", "assistant coach", "performance coach", "analyst", "manager"] as const;

/** Roles of a tournament roster: the team roster ones, plus someone filling in for this tournament only. */
export const ENTRANT_ROLES = [...ROSTER_ROLES, "stand_in"] as const;
export type EntrantRole = (typeof ENTRANT_ROLES)[number];

/** The entrant roles that play: coaches and staff never count as having played. */
export const ENTRANT_PLAYER_ROLES: string[] = ["player", "player-igl", "sub", "stand_in"];

/** Only these are the starting players, subs and stand ins are not. */
export function isStarterRole(role: string): boolean {
  return role === "player" || role === "player-igl";
}

export function entrantRolesFor(game: GameSlug): readonly EntrantRole[] {
  return gameHasIgl(game) ? ENTRANT_ROLES : ENTRANT_ROLES.filter((role) => role !== "player-igl");
}

/** Only players and subs have lanes, a coach or analyst entry does not. */
export const ROLES_WITH_LANES = ["player", "sub"] as const;

export function roleHasLanes(role: string): boolean {
  return (ROLES_WITH_LANES as readonly string[]).includes(role);
}

/** A sub can cover several lanes, a player has one. */
export function roleHasSeveralLanes(role: string): boolean {
  return role === "sub";
}

/** The selected lanes (in the order they were selected) after switching to a role: a role with one lane keeps the latest. */
export function lanesForRole(role: string, lanes: LeagueRole[]): LeagueRole[] {
  return roleHasLanes(role) && !roleHasSeveralLanes(role) ? lanes.slice(-1) : lanes;
}

/** The error of the lanes sent for a role, or null. A role without lanes drops them on save, so their number does not matter there. */
export function rosterLanesError(role: string, lanes: readonly string[]): "invalidLane" | "severalLanes" | null {
  if (!areLanes(lanes)) return "invalidLane";
  return roleHasLanes(role) && !roleHasSeveralLanes(role) && lanes.length > 1 ? "severalLanes" : null;
}

/** The roles a roster entry of this game can have: League has no in-game leader. */
export function rosterRolesFor(game: GameSlug): readonly (typeof ROSTER_ROLES)[number][] {
  return gameHasIgl(game) ? ROSTER_ROLES : ROSTER_ROLES.filter((role) => role !== "player-igl");
}

export function isRosterRoleOf(game: GameSlug, role: string): boolean {
  return (rosterRolesFor(game) as readonly string[]).includes(role);
}

/** The role as the game shows it: an entry saved as in-game leader before League dropped that role reads as a player. */
export function displayRosterRole(game: GameSlug, role: string): string {
  return role === "player-igl" && !gameHasIgl(game) ? "player" : role;
}

// Mirrors V1's App\Helpers\RosterRole::group()/barClass()/badgeClass() —
// buckets a role into a group purely for the card's accent color, then a
// per-group Tailwind class pair (colored left bar + badge). An inactive
// member always reads as the neutral "inactive" group regardless of role,
// same as V1. Colors are plain Tailwind palette entries (not the public
// site's --brand-yellow etc.) since admin uses the shadcn design system,
// not the public site's — see the admin/site component split.
export type RosterRoleGroup = "igl" | "player" | "sub" | "manager" | "staff" | "inactive";

const ROLE_GROUPS: Record<string, RosterRoleGroup> = {
  "player-igl": "igl",
  player: "player",
  sub: "sub",
  manager: "manager",
};

const GROUP_STYLES: Record<RosterRoleGroup, { bar: string; badgeBg: string; badgeText: string }> = {
  igl: { bar: "bg-purple-400", badgeBg: "bg-purple-400/10", badgeText: "text-purple-300" },
  player: { bar: "bg-amber-400", badgeBg: "bg-amber-400/10", badgeText: "text-amber-300" },
  sub: { bar: "bg-sky-400", badgeBg: "bg-sky-400/10", badgeText: "text-sky-300" },
  staff: { bar: "bg-purple-400", badgeBg: "bg-purple-400/10", badgeText: "text-purple-300" },
  manager: { bar: "bg-orange-400", badgeBg: "bg-orange-400/10", badgeText: "text-orange-300" },
  inactive: { bar: "bg-gray-500", badgeBg: "bg-gray-500/10", badgeText: "text-gray-400" },
};

export function rosterRoleGroup(role: string, isInactive: boolean): RosterRoleGroup {
  if (isInactive) return "inactive";
  return ROLE_GROUPS[role] ?? "staff";
}

export function rosterRoleStyles(role: string, isInactive: boolean) {
  return GROUP_STYLES[rosterRoleGroup(role, isInactive)];
}
