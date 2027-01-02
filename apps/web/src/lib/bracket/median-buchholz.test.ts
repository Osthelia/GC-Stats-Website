import { describe, expect, it } from "vitest";
import type { HeadToHeadRecord } from "@osthelia/bracket-engine";
import { buchholzMedianOf, buchholzOf } from "./median-buchholz";

const met = (wins: number, losses: number): HeadToHeadRecord => ({ wins, losses, mapDiff: 0, roundDiff: 0 });

describe("buchholzMedianOf", () => {
  const wins: Record<number, number> = { 1: 4, 2: 2, 3: 0, 4: 1 };
  const winsOf = (id: number) => wins[id] ?? 0;

  it("adds the opponents' wins without the best and the worst opponent, in hundredths", () => {
    const meetings = new Map([
      ["1", met(0, 1)],
      ["2", met(1, 0)],
      ["3", met(1, 0)],
      ["4", met(1, 0)],
    ]);
    // 4 + 2 + 0 + 1 without the 4 and the 0.
    expect(buchholzMedianOf(meetings, winsOf)).toBe(300);
  });

  it("counts a rematch once per match", () => {
    const meetings = new Map([
      ["1", met(1, 1)],
      ["2", met(1, 0)],
      ["3", met(1, 0)],
    ]);
    // 4 + 4 + 2 + 0 without one 4 and the 0.
    expect(buchholzMedianOf(meetings, winsOf)).toBe(600);
  });

  it("keeps every opponent with fewer than three, and is 0 without any", () => {
    expect(
      buchholzMedianOf(
        new Map([
          ["1", met(1, 0)],
          ["2", met(0, 1)],
        ]),
        winsOf,
      ),
    ).toBe(600);
    expect(buchholzMedianOf(undefined, winsOf)).toBe(0);
  });
});

describe("buchholzMedianOf with a disqualified opponent", () => {
  it("leaves out an opponent that is not counted, like a bye", () => {
    const wins: Record<number, number> = { 1: 4, 2: 2, 3: 0, 4: 1 };
    const meetings = new Map([
      ["1", met(0, 1)],
      ["2", met(1, 0)],
      ["3", met(1, 0)],
      ["4", met(1, 0)],
    ]);
    // Opponent 3 (0 wins) is disqualified: 4 + 2 + 1 without the 4 and the 1.
    expect(
      buchholzMedianOf(
        meetings,
        (id) => wins[id] ?? 0,
        (id) => id !== 3,
      ),
    ).toBe(200);
  });
});

describe("buchholzMedianOf with half wins", () => {
  it("takes an opponent's win against a disqualified team as half a win", () => {
    // Opponent 2 has 2 wins, one of them against a disqualified team: 1.5.
    const wins: Record<number, number> = { 1: 4, 2: 1.5, 3: 0, 4: 1 };
    const meetings = new Map([
      ["1", met(0, 1)],
      ["2", met(1, 0)],
      ["3", met(1, 0)],
      ["4", met(1, 0)],
    ]);
    // 4 + 1.5 + 0 + 1 without the 4 and the 0.
    expect(buchholzMedianOf(meetings, (id) => wins[id] ?? 0)).toBe(250);
  });
});

describe("buchholzOf", () => {
  const wins: Record<number, number> = { 1: 4, 2: 1.5, 3: 0, 4: 1 };
  const winsOf = (id: number) => wins[id] ?? 0;
  const meetings = new Map([
    ["1", met(1, 1)],
    ["2", met(1, 0)],
    ["3", met(1, 0)],
    ["4", met(1, 0)],
  ]);

  it("adds every opponent's wins in hundredths, a rematch once per match", () => {
    // 4 + 4 + 1.5 + 0 + 1.
    expect(buchholzOf(meetings, winsOf)).toBe(1050);
  });

  it("leaves out an opponent that is not counted, and is 0 without any", () => {
    expect(buchholzOf(meetings, winsOf, (id) => id !== 1)).toBe(250);
    expect(buchholzOf(undefined, winsOf)).toBe(0);
  });
});
