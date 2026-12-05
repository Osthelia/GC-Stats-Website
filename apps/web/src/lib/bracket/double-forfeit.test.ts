import { describe, expect, it } from "vitest";
import { EMPTY_POINTS } from "./config-types";
import { isDoubleForfeit } from "./group-progression";
import { entrantPoints, type PointsMatch } from "./points";
import { groupRecords, type StandingsMatch } from "./standings";

describe("double forfeit in a group", () => {
  const bothForfeited: StandingsMatch = { id: 1, entrantAId: 10, entrantBId: 20, winnerId: null, status: "completed", isForfeit: true };
  const won: StandingsMatch = { id: 2, entrantAId: 10, entrantBId: 30, winnerId: 10, status: "completed", isForfeit: false };

  it("is a completed forfeit without a winner", () => {
    expect(isDoubleForfeit(bothForfeited)).toBe(true);
    expect(isDoubleForfeit({ ...bothForfeited, winnerId: 10 })).toBe(false);
    expect(isDoubleForfeit({ ...bothForfeited, status: "live" })).toBe(false);
    expect(isDoubleForfeit({ ...bothForfeited, isForfeit: false })).toBe(false);
  });

  it("records a loss for both teams in their head to head", () => {
    const { meetings } = groupRecords([bothForfeited, won], []);
    expect(meetings.get(10)?.get("20")).toMatchObject({ wins: 0, losses: 1 });
    expect(meetings.get(20)?.get("10")).toMatchObject({ wins: 0, losses: 1 });
    expect(meetings.get(10)?.get("30")).toMatchObject({ wins: 1, losses: 0 });
  });

  it("ignores a completed match without a winner that is no forfeit", () => {
    const { meetings } = groupRecords([{ ...bothForfeited, isForfeit: false }], []);
    expect(meetings.size).toBe(0);
  });

  it("gives both teams the forfeit loss points", () => {
    const config = { ...EMPTY_POINTS, matchWin: 2, forfeitWin: 2, forfeitLoss: -1 };
    const played: PointsMatch[] = [{ entrantAId: 10, entrantBId: 20, winnerId: null, scoreA: -1, scoreB: -1, roundsA: null, roundsB: null, forfeit: true }];
    expect(entrantPoints(config, 10, played, false)).toBe(-1);
    expect(entrantPoints(config, 20, played, false)).toBe(-1);
  });
});
