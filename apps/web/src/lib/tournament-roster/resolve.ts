/**
 * GC-Stats - resolve
 *
 * Finds the GCS teams and people behind a parsed roster. A person is looked for by Riot account first,
 * then by X account, then by name. Nothing is written here. Server only.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { adminDb as db } from "@gc-stats/db/client";
import { gameTables, lolPersonAccounts, sharedPeople, valPersonEsportsAccounts } from "@gc-stats/db";
import type { GameSlug } from "@gc-stats/db/game";
import { parseRiotId } from "@gc-stats/lol-stats-engine";
import { getAccountByRiotId, type RiotRelayError } from "@/lib/riot-relay-client";
import { getLolAccountByRiotId, relayProblemKind } from "@/lib/lol-relay-client";
import { displayRosterRole, type EntrantRole } from "@/lib/roster-roles";
import { teamHandleKey, teamNameKey } from "./keys";
import type { ParsedMember, ParsedTeam } from "./parse";
import type { AnalysedMember, AnalysedTeam, MatchSource, PersonCandidate, RosterAccounts } from "./types";

export type RelayWarning = ReturnType<typeof relayProblemKind>;

/** The X handle of a stored profile link, lower case. */
function handleOfSocial(column: PgColumn): SQL<string | null> {
  return sql<string | null>`lower(substring(${column}->>'twitter' from '(?:twitter|x)\\.com/(?:#!/)?@?([A-Za-z0-9_]{1,15})'))`;
}

type ResolvedTeam = {
  team: { id: number; name: string } | null;
  /** Several teams match and none could be picked. */
  ambiguous: boolean;
};

async function resolveTeams(game: GameSlug, parsed: ParsedTeam[]): Promise<ResolvedTeam[]> {
  if (parsed.every((team) => !team.name && !team.twitter)) return parsed.map(() => ({ team: null, ambiguous: false }));
  const { teams, teamNameHistory, teamExternalLinks } = gameTables(game);

  // The team table is small enough to be matched in memory, on keys that ignore punctuation.
  const [rows, history, links] = await Promise.all([
    db
      .select({ id: teams.id, name: teams.name, shortName: teams.shortName, isActive: teams.isActive, twitter: handleOfSocial(teams.socials) })
      .from(teams)
      .where(eq(teams.isGhost, false)),
    db.select({ teamId: teamNameHistory.teamId, name: teamNameHistory.name }).from(teamNameHistory),
    db.select({ key: teamExternalLinks.externalKey, teamId: teamExternalLinks.teamId }).from(teamExternalLinks).where(eq(teamExternalLinks.source, "text")),
  ]);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const linked = new Map(links.map((link) => [link.key, link.teamId]));

  /** The only team among these, or the only active one. */
  const single = (ids: number[]): number | null => {
    const unique = [...new Set(ids)].filter((id) => byId.has(id));
    if (unique.length === 1) return unique[0]!;
    const active = unique.filter((id) => byId.get(id)!.isActive);
    return active.length === 1 ? active[0]! : null;
  };

  return parsed.map((team) => {
    const nameKey = team.name ? teamNameKey(team.name) : "";
    const handle = team.twitter?.toLowerCase() ?? null;
    const id =
      (handle ? linked.get(teamHandleKey(handle)) : undefined) ??
      (nameKey ? linked.get(nameKey) : undefined) ??
      (handle ? single(rows.filter((row) => row.twitter === handle).map((row) => row.id)) : null) ??
      (nameKey ? single(rows.filter((row) => teamNameKey(row.name) === nameKey).map((row) => row.id)) : null) ??
      (nameKey ? single(history.filter((row) => teamNameKey(row.name) === nameKey).map((row) => row.teamId)) : null) ??
      (nameKey ? single(rows.filter((row) => row.shortName && teamNameKey(row.shortName) === nameKey).map((row) => row.id)) : null);
    const found = id == null ? undefined : byId.get(id);
    if (found) return { team: { id: found.id, name: found.name }, ambiguous: false };
    const matches =
      (handle !== null && rows.some((row) => row.twitter === handle)) ||
      (!!nameKey &&
        (rows.some((row) => teamNameKey(row.name) === nameKey || (!!row.shortName && teamNameKey(row.shortName) === nameKey)) ||
          history.some((row) => byId.has(row.teamId) && teamNameKey(row.name) === nameKey)));
    return { team: null, ambiguous: matches };
  });
}

async function lookUpAccounts(game: GameSlug, members: ParsedMember[]) {
  const accounts = new Map<string, RosterAccounts>();
  let warning: RelayWarning | null = null;

  /** A client that can't answer is not asked again, its remaining lookups would fail the same way. */
  const down = { live: false, esports: false };
  const lookUp = async (client: keyof typeof down, request: () => Promise<{ ok: true; data: { puuid: string } } | { ok: false; error: RiotRelayError }>) => {
    if (down[client]) return null;
    const result = await request();
    if (result.ok) return result.data.puuid;
    if (result.error.kind !== "notFound" && result.error.kind !== "invalidRequest") {
      warning = relayProblemKind(result.error);
      down[client] = true;
    }
    return null;
  };

  for (const member of members) {
    const parsed = member.riotId ? parseRiotId(member.riotId) : null;
    if (!parsed || accounts.has(member.riotId!)) continue;
    const found: RosterAccounts = { live: null, esports: null };
    if (game === "lol") {
      found.live = await lookUp("live", () => getLolAccountByRiotId("europe", parsed.gameName, parsed.tagLine));
    } else {
      found.live = await lookUp("live", () => getAccountByRiotId("europe", parsed.gameName, parsed.tagLine));
      found.esports = await lookUp("esports", () => getAccountByRiotId("esports", parsed.gameName, parsed.tagLine));
    }
    accounts.set(member.riotId!, found);
  }
  return { accounts, warning: warning as RelayWarning | null };
}

/** Person ids by puuid, plus by stored Riot ID for League. */
async function peopleByAccount(game: GameSlug, accounts: RosterAccounts[], riotIds: string[]) {
  const puuids = accounts.flatMap((account) => [account.live, account.esports]).filter((puuid): puuid is string => !!puuid);
  const byPuuid = new Map<string, number>();
  const byRiotId = new Map<string, number>();

  if (game === "lol") {
    const lowered = riotIds.map((riotId) => riotId.toLowerCase());
    const clauses: SQL[] = [];
    if (puuids.length) clauses.push(inArray(lolPersonAccounts.puuid, puuids));
    if (lowered.length) clauses.push(inArray(sql`lower(${lolPersonAccounts.riotId})`, lowered));
    if (!clauses.length) return { byPuuid, byRiotId };
    const rows = await db
      .select({ puuid: lolPersonAccounts.puuid, riotId: lolPersonAccounts.riotId, personId: lolPersonAccounts.personId })
      .from(lolPersonAccounts)
      .where(or(...clauses));
    for (const row of rows) {
      byPuuid.set(row.puuid, row.personId);
      if (row.riotId) byRiotId.set(row.riotId.toLowerCase(), row.personId);
    }
  } else if (puuids.length) {
    const { people } = gameTables(game);
    const [live, esports] = await Promise.all([
      db.select({ puuid: people.valId, personId: people.id }).from(people).where(inArray(people.valId, puuids)),
      db
        .select({ puuid: valPersonEsportsAccounts.puuid, personId: valPersonEsportsAccounts.personId })
        .from(valPersonEsportsAccounts)
        .where(inArray(valPersonEsportsAccounts.puuid, puuids)),
    ]);
    for (const row of [...live, ...esports]) if (row.puuid) byPuuid.set(row.puuid, row.personId);
  }
  return { byPuuid, byRiotId };
}

/** The names a member can be known under on GCS, lower case. */
function namesOf(member: ParsedMember): string[] {
  const gameName = member.riotId ? parseRiotId(member.riotId)?.gameName : null;
  return [member.name, gameName, member.twitter].filter((name): name is string => !!name).map((name) => name.toLowerCase());
}

async function searchPeople(game: GameSlug, ids: number[], handles: string[], names: string[]) {
  const { personProfiles } = gameTables(game);
  const clauses: SQL[] = [];
  if (ids.length) clauses.push(inArray(sharedPeople.id, ids));
  if (handles.length) clauses.push(inArray(handleOfSocial(sharedPeople.socials), handles));
  if (names.length) {
    const list = sql.join(
      names.map((name) => sql`${name}`),
      sql`, `,
    );
    clauses.push(sql`lower(${sharedPeople.handle}) in (${list})`);
    clauses.push(
      sql`exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(${sharedPeople.aliases}) = 'array' then ${sharedPeople.aliases} else '[]'::jsonb end) as alias where lower(alias) in (${list}))`,
    );
  }
  if (!clauses.length) return [];
  return db
    .select({ id: sharedPeople.id, handle: sharedPeople.handle, aliases: sharedPeople.aliases, twitter: handleOfSocial(sharedPeople.socials) })
    .from(sharedPeople)
    .leftJoin(personProfiles, eq(personProfiles.personId, sharedPeople.id))
    .where(and(or(...clauses), sql`coalesce(${personProfiles.isGhost}, false) = false`));
}

/** People currently on each of these teams, to settle two people sharing a name. */
async function currentMembers(game: GameSlug, teamIds: number[]): Promise<Set<string>> {
  if (!teamIds.length) return new Set();
  const { rosterMemberships } = gameTables(game);
  const rows = await db
    .select({ teamId: rosterMemberships.teamId, personId: rosterMemberships.personId })
    .from(rosterMemberships)
    .where(and(inArray(rosterMemberships.teamId, teamIds), eq(rosterMemberships.hasLeft, false), sql`${rosterMemberships.period} @> CURRENT_DATE`));
  return new Set(rows.map((row) => `${row.teamId}:${row.personId}`));
}

export async function resolveRoster(
  game: GameSlug,
  parsed: ParsedTeam[],
  /** The team of each block when already known (import on one entrant). */
  knownTeam: { id: number; name: string } | null,
): Promise<{ teams: AnalysedTeam[]; warning: RelayWarning | null }> {
  const resolved: ResolvedTeam[] = knownTeam ? parsed.map(() => ({ team: knownTeam, ambiguous: false })) : await resolveTeams(game, parsed);
  const teams = resolved.map((entry) => entry.team);
  const members = parsed.flatMap((team) => team.members);

  const { accounts, warning } = await lookUpAccounts(game, members);
  const riotIds = members.map((member) => member.riotId).filter((riotId): riotId is string => !!riotId);
  const { byPuuid, byRiotId } = await peopleByAccount(game, [...accounts.values()], riotIds);

  const handles = [...new Set(members.flatMap((member) => (member.twitter ? [member.twitter.toLowerCase()] : [])))];
  const names = [...new Set(members.flatMap(namesOf))];
  const [people, roster] = await Promise.all([
    searchPeople(game, [...byPuuid.values(), ...byRiotId.values()], handles, names),
    currentMembers(
      game,
      teams.flatMap((team) => (team ? [team.id] : [])),
    ),
  ]);
  const byId = new Map(people.map((person) => [person.id, person]));

  const analyse = (member: ParsedMember, teamId: number | null): AnalysedMember => {
    const found = member.riotId ? (accounts.get(member.riotId) ?? { live: null, esports: null }) : { live: null, esports: null };
    const candidates = new Map<number, PersonCandidate>();
    const add = (ids: (number | undefined)[], via: MatchSource) => {
      for (const id of ids) {
        const person = id === undefined ? undefined : byId.get(id);
        if (person && !candidates.has(person.id)) candidates.set(person.id, { id: person.id, handle: person.handle, via });
      }
    };
    add(
      [
        found.live ? byPuuid.get(found.live) : undefined,
        found.esports ? byPuuid.get(found.esports) : undefined,
        member.riotId ? byRiotId.get(member.riotId.toLowerCase()) : undefined,
      ],
      "account",
    );
    const handle = member.twitter?.toLowerCase();
    if (handle) {
      add(
        people.filter((person) => person.twitter === handle).map((person) => person.id),
        "twitter",
      );
    }
    const wanted = new Set(namesOf(member));
    add(
      people
        .filter((person) =>
          [person.handle, ...(Array.isArray(person.aliases) ? (person.aliases as string[]) : [])].some((name) => wanted.has(String(name).toLowerCase())),
        )
        .map((person) => person.id),
      "name",
    );

    const list = [...candidates.values()];
    // The strongest kind of match wins, the team's current roster settles a tie.
    const best = list.filter((candidate) => candidate.via === list[0]?.via);
    const onTeam = teamId === null ? [] : best.filter((candidate) => roster.has(`${teamId}:${candidate.id}`));
    const person = best.length === 1 ? best[0]! : onTeam.length === 1 ? onTeam[0]! : null;

    // A text may name an in game leader in a game that has none.
    return { ...member, role: displayRosterRole(game, member.role) as EntrantRole, person, candidates: list, accounts: found };
  };

  return {
    warning,
    teams: parsed.map((team, index) => ({
      sourceName: team.name,
      sourceTwitter: team.twitter,
      team: teams[index] ?? null,
      ambiguousTeam: resolved[index]?.ambiguous ?? false,
      members: team.members.map((member) => analyse(member, teams[index]?.id ?? null)),
    })),
  };
}
