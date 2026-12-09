import type { SeriesAverage } from "@gc-stats/lol-stats-engine";
import { describe, expect, it } from "vitest";
import type { LeagueMatchGame } from "./match-league-games";
import { averageScoreRows, championIconMap, formatGameDuration, gameScoreRows } from "./league-scoreboard";

const player = (overrides: Record<string, unknown>) => ({
  entrantId: 1,
  personId: 1,
  handle: "p",
  role: "TOP",
  championName: "Ahri",
  championIconUrl: "ahri.png",
  hasStats: true,
  kills: 1,
  deaths: 2,
  assists: 3,
  killParticipation: 50,
  csPerMinute: 7,
  goldPerMinute: 400,
  ...overrides,
});
const game = (players: unknown[]) => ({ players }) as unknown as LeagueMatchGame;

describe("formatGameDuration", () => {
  it("formats m:ss", () => {
    expect(formatGameDuration(1985)).toBe("33:05");
    expect(formatGameDuration(59)).toBe("0:59");
    expect(formatGameDuration(600)).toBe("10:00");
  });
});

describe("championIconMap", () => {
  it("maps every champion to its icon across games and skips empty picks", () => {
    const map = championIconMap([game([player({}), player({ championName: null })]), game([player({ championName: "Zed", championIconUrl: null })])]);
    expect([...map]).toEqual([
      ["Ahri", "ahri.png"],
      ["Zed", null],
    ]);
  });
});

describe("gameScoreRows", () => {
  it("keeps the team players in lane order", () => {
    const rows = gameScoreRows(
      game([
        player({ handle: "sup", role: "UTILITY" }),
        player({ handle: "top", role: "TOP" }),
        player({ handle: "other", entrantId: 2 }),
        player({ handle: "mid", role: "MIDDLE" }),
      ]),
      1,
    );
    expect(rows.map((r) => r.handle)).toEqual(["top", "mid", "sup"]);
  });

  it("shows the champion or none", () => {
    const [withChampion, without] = gameScoreRows(game([player({}), player({ championName: null, role: "JUNGLE" })]), 1);
    expect(withChampion!.champions).toEqual([{ name: "Ahri", iconUrl: "ahri.png" }]);
    expect(without!.champions).toEqual([]);
  });
});

describe("averageScoreRows", () => {
  const average = (overrides: Record<string, unknown>) =>
    ({
      entrantId: 1,
      personId: 1,
      handle: "h",
      role: "TOP",
      champions: ["Ahri", "Zed"],
      hasStats: true,
      kills: 1,
      deaths: 1,
      assists: 1,
      killParticipation: 1,
      csPerMinute: 1,
      goldPerMinute: 1,
      ...overrides,
    }) as unknown as SeriesAverage;

  it("filters by team, orders by lane and resolves champion icons", () => {
    const icons = new Map<string, string | null>([["Ahri", "ahri.png"]]);
    const rows = averageScoreRows([average({ handle: "b", role: "BOTTOM" }), average({ handle: "x", entrantId: 2 }), average({ handle: "t" })], 1, icons);
    expect(rows.map((r) => r.handle)).toEqual(["t", "b"]);
    expect(rows[0]!.champions).toEqual([
      { name: "Ahri", iconUrl: "ahri.png" },
      { name: "Zed", iconUrl: null },
    ]);
  });
});
