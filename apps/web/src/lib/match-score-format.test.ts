import { describe, expect, it } from "vitest";
import { formatSideScore } from "./match-score-format";

describe("formatSideScore", () => {
  it("shows W and FF when every game was forfeited", () => {
    expect([formatSideScore(1, 10, 10), formatSideScore(0, 20, 10)]).toEqual(["W", "FF"]);
    // Valorant Bo1: the match score is the one of the forfeited map.
    expect([formatSideScore(-1, 10, 20), formatSideScore(13, 20, 20)]).toEqual(["FF", "W"]);
  });

  it("keeps a forfeit entered on the match, a double forfeit and a bye", () => {
    expect([formatSideScore(1, 10, null), formatSideScore(-1, 20, null)]).toEqual(["1", "FF"]);
    expect([formatSideScore(-1, 10, null), formatSideScore(-1, 20, null)]).toEqual(["FF", "FF"]);
    expect([formatSideScore(1, 10, null), formatSideScore(-1, null, null)]).toEqual(["1", "BYE"]);
  });
});
