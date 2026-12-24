/**
 * GC-Stats - roster-draft
 *
 * The editable state of the roster review screen, built from an analysed text or from a saved roster.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { parseRiotId } from "@gc-stats/lol-stats-engine";
import type { EntrantRole } from "@/lib/roster-roles";
import type { RosterEntrant } from "@/lib/tournament-roster/admin-data";
import type { AnalysedTeam, PersonCandidate, RosterAccounts, RosterBlockInput } from "@/lib/tournament-roster/types";

export type DraftMember = {
  key: string;
  include: boolean;
  role: EntrantRole;
  /** "new" creates the person, "existing" uses the picked one. */
  mode: "existing" | "new";
  person: { id: number; handle: string } | null;
  newHandle: string;
  candidates: PersonCandidate[];
  name: string | null;
  twitter: string | null;
  riotId: string | null;
  accounts: RosterAccounts;
};

export type DraftBlock = {
  key: string;
  entrantId: number | null;
  entrantName: string | null;
  /** Read from a text, as opposed to the edit of a saved roster. */
  imported: boolean;
  createTeam: boolean;
  /** Several existing teams match the imported one. */
  ambiguousTeam: boolean;
  team: { id: number; name: string } | null;
  newTeamName: string;
  sourceName: string | null;
  sourceTwitter: string | null;
  /** Null registers the team only. */
  members: DraftMember[] | null;
};

let nextKey = 0;
const newKey = () => `draft-${++nextKey}`;

export function emptyMember(): DraftMember {
  return {
    key: newKey(),
    include: true,
    role: "player",
    mode: "existing",
    person: null,
    newHandle: "",
    candidates: [],
    name: null,
    twitter: null,
    riotId: null,
    accounts: { live: null, esports: null },
  };
}

export function blockOfEntrant(entrant: RosterEntrant): DraftBlock {
  return {
    key: newKey(),
    entrantId: entrant.id,
    entrantName: entrant.displayName,
    imported: false,
    createTeam: false,
    ambiguousTeam: false,
    team: entrant.team,
    newTeamName: "",
    sourceName: null,
    sourceTwitter: null,
    members: entrant.members.length
      ? entrant.members.map((member) => ({
          ...emptyMember(),
          role: member.role as EntrantRole,
          person: { id: member.personId, handle: member.handle },
        }))
      : [emptyMember()],
  };
}

export function blocksOfAnalysis(teams: AnalysedTeam[], entrant: RosterEntrant | null, teamsOnly: boolean, canCreatePeople: boolean): DraftBlock[] {
  return teams.map((team) => ({
    key: newKey(),
    entrantId: entrant?.id ?? null,
    entrantName: entrant?.displayName ?? null,
    imported: true,
    createTeam: !entrant && !team.team && !team.ambiguousTeam && !!team.sourceName,
    ambiguousTeam: !entrant && team.ambiguousTeam,
    team: entrant?.team ?? team.team,
    newTeamName: team.sourceName ?? "",
    sourceName: team.sourceName,
    sourceTwitter: team.sourceTwitter,
    members: teamsOnly
      ? null
      : team.members.map((member) => ({
          key: newKey(),
          // A handle inside a sentence is only kept when it is someone known.
          include: !member.fromProse || member.person !== null,
          role: member.role,
          mode: member.person || member.candidates.length || !canCreatePeople ? ("existing" as const) : ("new" as const),
          person: member.person,
          newHandle: member.name ?? (member.riotId ? (parseRiotId(member.riotId)?.gameName ?? "") : ""),
          candidates: member.candidates,
          name: member.name,
          twitter: member.twitter,
          riotId: member.riotId,
          accounts: member.accounts,
        })),
  }));
}

/** The excluded members are not sent, `indexes` maps the sent ones back to their row for the errors. */
export function blockInput(block: DraftBlock): { input: RosterBlockInput; indexes: number[] } {
  const indexes: number[] = [];
  const members = block.members?.flatMap((member, index) => {
    // A row added by hand and left empty is not a member.
    const blank = !member.person && !member.newHandle && !member.twitter && !member.riotId && !member.name && member.mode === "existing";
    if (!member.include || blank) return [];
    indexes.push(index);
    return [
      {
        role: member.role,
        personId: member.mode === "existing" ? (member.person?.id ?? null) : null,
        // Left empty so the server asks to pick someone rather than creating a person.
        handle: member.mode === "new" ? member.newHandle || member.twitter || "" : "",
        twitter: member.twitter,
        riotId: member.riotId,
        accounts: member.accounts,
      },
    ];
  });
  return {
    indexes,
    input: {
      entrantId: block.entrantId,
      teamId: block.entrantId === null && !block.createTeam ? (block.team?.id ?? null) : null,
      newTeamName: block.entrantId === null && block.createTeam ? block.newTeamName : "",
      sourceName: block.sourceName,
      sourceTwitter: block.sourceTwitter,
      // An import that names nobody must not empty a saved roster, only a manual edit can.
      members: block.imported && !members?.length ? null : (members ?? null),
    },
  };
}
