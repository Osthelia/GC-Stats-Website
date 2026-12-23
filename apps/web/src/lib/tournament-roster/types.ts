/**
 * GC-Stats - types
 *
 * Shapes shared by the roster review screen and its server actions.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { EntrantRole } from "@/lib/roster-roles";

export const MAX_ROSTER_TEXT_LENGTH = 20_000;
export const MAX_ROSTER_TEAMS = 128;
export const MAX_ROSTER_MEMBERS = 30;

/** How a person was recognised: their Riot account, their X account, or only their name. */
export type MatchSource = "account" | "twitter" | "name";

export type PersonCandidate = { id: number; handle: string; via: MatchSource };

export type RosterAccounts = {
  /** Riot account on the live servers (League: the only one). */
  live: string | null;
  /** Valorant only, the account of the esports client. */
  esports: string | null;
};

export type AnalysedMember = {
  name: string | null;
  twitter: string | null;
  riotId: string | null;
  role: EntrantRole;
  fromProse: boolean;
  /** Null when nobody or several people match. */
  person: PersonCandidate | null;
  candidates: PersonCandidate[];
  accounts: RosterAccounts;
};

export type AnalysedTeam = {
  sourceName: string | null;
  sourceTwitter: string | null;
  team: { id: number; name: string } | null;
  /** Several teams match the source, none is picked. */
  ambiguousTeam: boolean;
  members: AnalysedMember[];
};

export type RosterMemberInput = {
  role: string;
  /** Null to create the person. */
  personId: number | null;
  handle: string;
  twitter: string | null;
  riotId: string | null;
  accounts: RosterAccounts;
};

export type RosterBlockInput = {
  entrantId: number | null;
  teamId: number | null;
  /** Creates the team, when neither an entrant nor a team is given. */
  newTeamName: string;
  /** The name and X handle of the team on the imported text, remembered for the next imports. */
  sourceName: string | null;
  sourceTwitter: string | null;
  /** Null leaves the roster as it is, the block then only registers the team. */
  members: RosterMemberInput[] | null;
};
