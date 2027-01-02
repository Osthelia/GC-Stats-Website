import { describe, expect, it, vi } from "vitest";
import { gameTables } from "@gc-stats/db";
import type { Tx } from "./repository";
import { computeContainerStandings } from "./standings";

vi.mock("./repository", () => ({ listMatchMapResults: async () => [] }));

// A 15 team Swiss group over 7 rounds, winner first. "BYE" is a disqualified entrant that forfeits every match.
const ROUNDS = [
  "SK SO, MR BR, BI AU, VI AL, ZE N9, FF NE, GW LY, GH BYE",
  "SK ZE, MR FF, GW BI, VI GH, SO AL, BR N9, AU NE, LY BYE",
  "SK GW, VI MR, BI BR, AU ZE, FF LY, SO GH, AL N9, NE BYE",
  "VI SK, SO MR, FF BI, GW AU, ZE NE, BR LY, AL GH, N9 BYE",
  "GW VI, SK FF, SO BI, MR AL, AU BR, ZE BYE, N9 LY, NE GH",
  "SK MR, VI SO, ZE GW, FF AU, BI NE, AL LY, BR BYE, N9 GH",
  "SK BI, VI AU, GW AL, SO BR, FF N9, ZE GH, MR BYE, NE LY",
].map((round) => round.split(", ").map((match) => match.split(" ") as [string, string]));

const NAMES = [...new Set(ROUNDS.flat(2))];
const idOf = (name: string) => NAMES.indexOf(name) + 1;

const MATCHES = ROUNDS.flatMap((round, i) =>
  round.map(([winner, loser]) => ({
    round: i + 1,
    entrantAId: idOf(winner),
    entrantBId: idOf(loser),
    winnerId: idOf(winner),
    status: "completed",
    isForfeit: loser === "BYE",
  })),
).map((match, i) => ({ id: i + 1, ...match }));

/** Answers each select with the rows of the table it reads, whatever the filter. */
function fakeTx(storedEntries: unknown[]): Tx {
  const { groupEntries, matches, entrants } = gameTables("valorant");
  const rows = new Map<unknown, unknown[]>([
    [groupEntries, storedEntries],
    [matches, MATCHES],
    [entrants, [{ id: idOf("BYE") }]],
  ]);
  return { select: () => ({ from: (table: unknown) => ({ where: async () => rows.get(table) }) }) } as unknown as Tx;
}

const table = async (storedEntries: unknown[]) =>
  (
    await computeContainerStandings("valorant", fakeTx(storedEntries), 1, {
      type: "swiss",
      maxRounds: 7,
      tiebreakers: ["buchholz"],
      sharedRanks: true,
      byeWeight: 1,
    })
  ).map((s) => [s.rank, NAMES[Number(s.id) - 1], s.wins, s.buchholz / 100]);

const EXPECTED = [
  [1, "SK", 6, 33],
  [2, "VI", 6, 27],
  [3, "GW", 5, 27],
  [4, "SO", 5, 26],
  [5, "FF", 5, 23],
  [6, "ZE", 5, 21],
  [7, "MR", 4, 28],
  [8, "AU", 3, 30],
  [8, "BI", 3, 30],
  [10, "AL", 3, 25],
  [11, "BR", 3, 19],
  [12, "N9", 3, 18],
  [12, "NE", 3, 18],
  [14, "GH", 1, 25],
  [15, "LY", 1, 22],
];
// Teams that share a rank are listed in no particular order here (they have no seed).
const sorted = (rows: unknown[][]) => [...rows].sort((a, b) => Number(a[0]) - Number(b[0]) || String(a[1]).localeCompare(String(b[1])));

describe("computeContainerStandings with Buchholz", () => {
  it("works it out from the matches for teams that were never added to the group", async () => {
    expect(sorted(await table([]))).toEqual(EXPECTED);
  });

  it("ignores an outdated stored value", async () => {
    const stored = NAMES.filter((name) => name !== "BYE").map((name, i) => ({ entrantId: idOf(name), seed: null, hadBye: false, buchholz: i * 100 }));
    expect(sorted(await table(stored))).toEqual(EXPECTED);
  });
});
