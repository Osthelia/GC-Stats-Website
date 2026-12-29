/**
 * GC-Stats - leaguepedia-game.test
 *
 * Unit tests for parseGamePages: games with puuids, and games from 2022 that have none.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia License v1.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it, vi } from "vitest";
import { isPlaceholderPuuid, validateImport } from "@gc-stats/lol-stats-engine";
import { parseGamePages } from "./leaguepedia-game";

vi.mock("@gc-stats/storage", () => ({ readLolImport: vi.fn() }));
vi.mock("@/lib/leaguepedia-client", () => ({ fetchLeaguepediaPages: vi.fn() }));

const ID = "ESPORTSTMNT06_2580405";
const numbers = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** The two wiki pages of a game. `puuidOf` leaves the puuid out when it returns undefined, as the 2022 pages do. */
function pages(puuidOf: (participantId: number) => string | undefined) {
  const players = numbers.map((participantId) => ({ participantId, puuid: puuidOf(participantId) }));
  const match = {
    gameId: 2580405,
    platformId: "ESPORTSTMNT06",
    gameCreation: 1663085582389,
    gameDuration: 1750,
    participants: players.map((p) => ({ ...p, teamId: p.participantId <= 5 ? 100 : 200, summonerName: `Player ${p.participantId}` })),
    teams: [{ teamId: 100 }, { teamId: 200 }],
  };
  const timeline = { gameId: 2580405, frameInterval: 60000, frames: [], participants: players };
  return [
    { title: "V5 data:ESPORTSTMNT06 2580405", wikitext: JSON.stringify(match) },
    { title: "V5 data:ESPORTSTMNT06 2580405/Timeline", wikitext: JSON.stringify(timeline) },
  ];
}

function validated(puuidOf: (participantId: number) => string | undefined) {
  const parsed = parseGamePages(ID, pages(puuidOf));
  if (!parsed.ok) throw new Error(parsed.error.kind);
  const validation = validateImport(parsed.payload.match, parsed.payload.timeline);
  if (!validation.ok) throw new Error(validation.errors.join("; "));
  return validation.match;
}

describe("parseGamePages", () => {
  it("gives the players of a game without puuids one placeholder id each, the same in match and timeline", () => {
    const match = validated(() => undefined);
    const puuids = match.info.participants.map((p) => p.puuid);
    expect(new Set(puuids).size).toBe(10);
    expect(puuids.every(isPlaceholderPuuid)).toBe(true);
    expect(match.metadata.participants).toEqual(puuids);
    expect(match.info.participants[0]!.summonerName).toBe("Player 1");
  });

  it("keeps the puuids a game has", () => {
    const match = validated((id) => `puuid-${id}`);
    expect(match.info.participants.map((p) => p.puuid)).toEqual(numbers.map((id) => `puuid-${id}`));
  });
});
