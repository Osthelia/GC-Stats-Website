/**
 * GC-Stats - parse
 *
 * Reads rosters out of pasted text: a team announcement, a tournament site page, a list. Pure, so it is only
 * a first guess that the admin checks on the review screen before anything is saved.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { EntrantRole } from "@/lib/roster-roles";

/** "single" is one roster, "multi" one blank line separated block per team, "teams" one team name per line. */
export const ROSTER_TEXT_MODES = ["single", "multi", "teams"] as const;
export type RosterTextMode = (typeof ROSTER_TEXT_MODES)[number];

export type ParsedMember = {
  name: string | null;
  /** X handle without the "@". */
  twitter: string | null;
  riotId: string | null;
  role: EntrantRole;
  /** Found inside a sentence, so maybe not a member at all. */
  fromProse: boolean;
};

export type ParsedTeam = { name: string | null; twitter: string | null; members: ParsedMember[] };

export type ParsedRoster = { teams: ParsedTeam[]; ignored: string[] };

/** Codes written alone, only read in upper case outside of brackets. */
const ROLE_CODES: Record<string, EntrantRole> = {
  c: "coach",
  hc: "coach",
  ac: "assistant coach",
  pc: "performance coach",
  m: "manager",
  igl: "player-igl",
  sub: "sub",
};

const ROLE_WORDS: Record<string, EntrantRole> = {
  player: "player",
  joueur: "player",
  captain: "player-igl",
  capitaine: "player-igl",
  "in game leader": "player-igl",
  sub: "sub",
  substitute: "sub",
  remplaçant: "sub",
  remplaçante: "sub",
  remplacant: "sub",
  remplacante: "sub",
  "stand in": "stand_in",
  standin: "stand_in",
  coach: "coach",
  "head coach": "coach",
  entraîneur: "coach",
  entraineur: "coach",
  "assistant coach": "assistant coach",
  "asst coach": "assistant coach",
  "coach assistant": "assistant coach",
  "coach adjoint": "assistant coach",
  "entraîneur adjoint": "assistant coach",
  "performance coach": "performance coach",
  analyst: "analyst",
  analyste: "analyst",
  manager: "manager",
  "team manager": "manager",
  gm: "manager",
  igl: "player-igl",
};

/** Lines that only name the group of the following ones. */
const SECTIONS: Record<string, EntrantRole> = {
  ...ROLE_WORDS,
  players: "player",
  joueurs: "player",
  roster: "player",
  lineup: "player",
  "line up": "player",
  subs: "sub",
  substitutes: "sub",
  bench: "sub",
  remplaçants: "sub",
  "stand ins": "stand_in",
  coaches: "coach",
  staff: "coach",
  "coaching staff": "coach",
  analysts: "analyst",
  managers: "manager",
  management: "manager",
};

const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u{FE0F}\u{200B}-\u{200D}\u{2060}\u{FEFF}\u{E0020}-\u{E007F}]/gu;
const BULLET = /^(?:[\s\-–—•·▪◦*>|➤»→]+|\d{1,2}[.)]\s+)+/u;
const PROFILE_URL = /(?:https?:\/\/)?(?:www\.)?(?<![A-Za-z0-9])(?:twitter|x)\.com\/(?:#!\/)?([A-Za-z0-9_]{1,15})(?:[/?]\S*)?/gi;
const OTHER_URL = /https?:\/\/\S+/gi;
const HANDLE = /(?<![A-Za-z0-9_.])@([A-Za-z0-9_]{1,15})(?![A-Za-z0-9_])/g;
// No space before the "#", so a hashtag after a word is not read as a Riot ID.
const RIOT_ID = /^(.*[^\s#])#([\p{L}\p{N}]{3,5})(?![\p{L}\p{N}_])/u;
const PROSE_WORDS =
  /(?<!\p{L})(our|the|welcome|nouveau|nouvelle|introducing|roster|lineup|team|with|new|please|proud|announce|nous|notre|voici|bienvenue)(?!\p{L})/iu;
const MAX_NAME_WORDS = 4;

function wordKey(text: string): string {
  return text.toLowerCase().replace(/[-_]/g, " ").replace(/\s+/g, " ").trim();
}

function roleOf(token: string): EntrantRole | null {
  const key = wordKey(token.replace(/\.$/, ""));
  return ROLE_CODES[key] ?? ROLE_WORDS[key] ?? null;
}

/** A role outside brackets: a code must be in upper case, "m" alone can be part of a name. */
function bareRoleOf(token: string): EntrantRole | null {
  const key = wordKey(token);
  if (ROLE_WORDS[key]) return ROLE_WORDS[key];
  return token === token.toUpperCase() ? (ROLE_CODES[key] ?? null) : null;
}

/** Staff wins over player ("Coach / Sub"), IGL over a plain player. */
function mainRole(roles: EntrantRole[]): EntrantRole | null {
  const staff = roles.find((role) => role !== "player" && role !== "player-igl" && role !== "sub" && role !== "stand_in");
  return staff ?? roles.find((role) => role !== "player") ?? roles[0] ?? null;
}

const BARE_ROLE = [...new Set([...Object.keys(ROLE_WORDS), ...Object.keys(ROLE_CODES)])]
  .sort((a, b) => b.length - a.length)
  .map((word) => word.replace(/ /g, "[\\s_-]+"))
  .join("|");
// A hyphen only separates a role when spaced, "Sub-Zero" or "Coach-K" are names.
const ROLE_SEPARATOR = "(?:\\s*[:|–—]\\s*|\\s+-\\s*|\\s*-\\s+|\\s+)";
const PREFIX_ROLE = new RegExp(`^(${BARE_ROLE})${ROLE_SEPARATOR}(?=\\S)`, "i");
const SUFFIX_ROLE = new RegExp(`${ROLE_SEPARATOR}(${BARE_ROLE})$`, "i");

function extractRole(line: string): { rest: string; role: EntrantRole | null } {
  const roles: EntrantRole[] = [];
  let rest = line.replace(/[([{]([^()[\]{}]{1,30})[)\]}]/g, (whole, inside: string) => {
    const found = inside.split(/[/,&+]/).map((part) => roleOf(part.trim()));
    if (found.some((role) => role === null)) return whole;
    roles.push(...(found as EntrantRole[]));
    return " ";
  });
  rest = rest.trim();
  for (const pattern of [PREFIX_ROLE, SUFFIX_ROLE]) {
    const match = pattern.exec(rest);
    const role = match ? bareRoleOf(match[1]!) : null;
    if (!match || !role) continue;
    roles.push(role);
    rest = (pattern === PREFIX_ROLE ? rest.slice(match[0].length) : rest.slice(0, match.index)).trim();
  }
  return { rest, role: mainRole(roles) };
}

function cleanName(segment: string): string {
  // A quoted nickname inside a full name is the name people play under.
  const quoted = /["“«]\s*([^"“”«»]{2,30}?)\s*["”»]/.exec(segment);
  return (quoted?.[1] ?? segment)
    .replace(/\(\s*\)|\[\s*\]/g, " ")
    .replace(/^[\s:|\-–—.,()[\]]+|[\s:|\-–—,()[\]]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

type ReadLine = { members: ParsedMember[]; prose: boolean };

function readLine(line: string, sectionRole: EntrantRole): ReadLine {
  const profiles: string[] = [];
  let text = line.replace(PROFILE_URL, (_, handle: string) => {
    profiles.push(handle);
    return " ";
  });
  const { rest, role } = extractRole(text.replace(OTHER_URL, " "));
  text = rest;
  const handles = [...profiles, ...[...text.matchAll(HANDLE)].map((match) => match[1]!)];
  text = text.replace(HANDLE, " ");

  const segments = text.split(/[|•·;\t]|\s[-–—/]\s/);
  let riotId: string | null = null;
  const names: string[] = [];
  for (const segment of segments) {
    const riot: RegExpExecArray | null = riotId ? null : RIOT_ID.exec(segment.trim());
    if (riot) {
      const gameName = cleanName(riot[1]!);
      // A Riot name has at most 16 characters, anything longer has other words in front of it.
      riotId = `${gameName.length > 16 ? gameName.split(" ").at(-1) : gameName}#${riot[2]}`;
      continue;
    }
    const name = cleanName(segment.replace(/(?<!\S)#\S+/g, " "));
    if (name && /[\p{L}\p{N}]/u.test(name)) names.push(name);
  }

  const effective = role ?? sectionRole;
  const member = (values: Partial<ParsedMember>, fromProse = false): ParsedMember => ({
    name: null,
    twitter: null,
    riotId: null,
    role: effective,
    fromProse,
    ...values,
  });

  // A comma list is split before the sentence test, which would count the words of the whole list.
  const listed = names[0]?.split(",").map(cleanName).filter(Boolean) ?? [];
  const isList =
    !riotId &&
    handles.length === 0 &&
    names.length === 1 &&
    listed.length > 1 &&
    listed.every((name) => name.split(" ").length <= 2) &&
    !PROSE_WORDS.test(names[0]!) &&
    !/[.!?…]$/.test(line);
  if (isList) return { members: listed.map((name) => member({ name })), prose: false };

  const words = names.join(" ").split(" ").filter(Boolean);
  const prose = !riotId && (words.length > MAX_NAME_WORDS || (words.length > 1 && (PROSE_WORDS.test(names.join(" ")) || /[.!?…]$/.test(line))));
  if (prose) return { members: handles.map((twitter) => member({ twitter }, true)), prose: true };

  if (riotId) return { members: [member({ riotId, twitter: handles[0] ?? null, name: names[0] ?? null })], prose: false };
  if (handles.length > 1) return { members: handles.map((twitter) => member({ twitter })), prose: false };
  if (handles.length === 1) return { members: [member({ twitter: handles[0]!, name: names[0] ?? null })], prose: false };

  return { members: names[0] ? [member({ name: names[0] })] : [], prose: false };
}

function readTeamHeader(line: string): ParsedTeam {
  const marked = line.replace(/^[=[#\s]+|[=\]:\s]+$/g, "");
  const handle = [...marked.matchAll(HANDLE)][0]?.[1] ?? null;
  const name = cleanName(marked.replace(HANDLE, " "));
  return { name: name || handle, twitter: handle, members: [] };
}

/** Whether a line names a team rather than a member: the first one of a block, or a marked one. */
function isTeamHeader(line: string, startsBlock: boolean): boolean {
  if (RIOT_ID.test(line)) return false;
  if (/^(==.+|\[.+\])$/.test(line) || /[^\s:]\s*:$/.test(line)) return true;
  return startsBlock && extractRole(line).role === null;
}

function memberKey(member: ParsedMember): string {
  return (member.riotId ?? member.twitter ?? member.name ?? "").toLowerCase();
}

export function parseRosterText(text: string, mode: RosterTextMode): ParsedRoster {
  const teams: ParsedTeam[] = [];
  const ignored: string[] = [];
  let team: ParsedTeam | null = null;
  let section: EntrantRole = "player";
  let sectionUsed = false;
  let startsBlock = true;
  // The member of the line above, for a role written under the name.
  let previous: ParsedMember | null = null;

  const current = (): ParsedTeam => {
    if (team) return team;
    team = { name: null, twitter: null, members: [] };
    teams.push(team);
    return team;
  };

  for (const raw of text.normalize("NFKC").split(/\r?\n/)) {
    if (!raw.trim()) {
      startsBlock = true;
      previous = null;
      if (sectionUsed) section = "player";
      if (mode === "multi") team = null;
      continue;
    }
    const line = raw.replace(EMOJI, " ").replace(BULLET, "").replace(/\s+/g, " ").trim();
    if (!line || /^(#[^\s#]+\s*)+$/.test(line)) continue;

    if (previous && /^\(.+\)$/.test(line)) {
      const { rest, role } = extractRole(line);
      if (!rest && role) {
        previous.role = mainRole([previous.role, role])!;
        continue;
      }
    }

    const sectionRole = SECTIONS[wordKey(line.replace(/\s*:$/, ""))];
    if (sectionRole) {
      section = sectionRole;
      sectionUsed = false;
      previous = null;
      continue;
    }

    if (mode === "teams") {
      teams.push(readTeamHeader(line));
      continue;
    }

    if (mode === "multi" && isTeamHeader(line, startsBlock && team === null)) {
      team = readTeamHeader(line);
      teams.push(team);
      section = "player";
      startsBlock = false;
      previous = null;
      continue;
    }
    startsBlock = false;

    const read = readLine(line, section);
    previous = read.prose ? null : (read.members.at(-1) ?? null);
    if (read.prose || read.members.length === 0) ignored.push(line);
    if (read.members.length === 0) continue;
    const target = current();
    for (const member of read.members) {
      const key = memberKey(member);
      if (!target.members.some((other) => memberKey(other) === key && other.role === member.role)) target.members.push(member);
    }
    sectionUsed = true;
  }

  const seen = new Set<string>();
  const kept = teams.filter((entry) => {
    if (mode !== "teams") return entry.members.length > 0 || entry.name !== null;
    const key = (entry.name ?? "").toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { teams: kept, ignored };
}
