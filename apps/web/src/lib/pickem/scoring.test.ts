import { describe, expect, it } from "vitest";
import {
  DEFAULT_PICKEM_SCORING,
  bracketMatchMaxPoints,
  defaultPickemScoring,
  isCorrectGroupMatchPick,
  scoreBracketMatchPick,
  scoreGroupMatchPick,
  scoreStandingPick,
} from "./scoring";

const base = { predictedWinnerId: 1, predictedOpponentId: 2, round: 1, actualEntrantAId: 1, actualEntrantBId: 2, actualWinnerId: 1 };

describe("defaultPickemScoring", () => {
  it("uses the current defaults from version 2", () => {
    expect(defaultPickemScoring(2)).toBe(DEFAULT_PICKEM_SCORING);
  });

  it("keeps the legacy defaults for version 1", () => {
    expect(defaultPickemScoring(1)).toMatchObject({ teamCorrectPoints: 1, outcomeCorrectPoints: 3 });
  });
});

describe("bracketMatchMaxPoints", () => {
  it("adds team points and round scaled winner points", () => {
    expect(bracketMatchMaxPoints(2, { ...DEFAULT_PICKEM_SCORING, teamCorrectPoints: 1 })).toBe(1 + 4 + 2 * 2);
  });
});

describe("scoreBracketMatchPick", () => {
  const config = DEFAULT_PICKEM_SCORING;

  it("scores nothing while a side of the real match is unknown", () => {
    expect(scoreBracketMatchPick({ ...base, actualEntrantBId: null, config, scoringVersion: 2 })).toBe(0);
  });

  it("gives full points for the right winner and opponent", () => {
    expect(scoreBracketMatchPick({ ...base, config, scoringVersion: 2 })).toBe(4 + 2);
  });

  it("halves (rounded up) the winner points when the opponent is wrong", () => {
    expect(scoreBracketMatchPick({ ...base, predictedOpponentId: 99, config, scoringVersion: 2 })).toBe(3);
  });

  it("does not halve on version 1", () => {
    expect(scoreBracketMatchPick({ ...base, predictedOpponentId: 99, config: defaultPickemScoring(1), scoringVersion: 1 })).toBe(1 + 3 + 2);
  });

  it("scores zero when no predicted team really plays", () => {
    expect(scoreBracketMatchPick({ ...base, predictedWinnerId: 50, predictedOpponentId: 60, config, scoringVersion: 2 })).toBe(0);
  });

  it("gives team points even when the winner is wrong", () => {
    const withTeam = { ...config, teamCorrectPoints: 2 };
    expect(scoreBracketMatchPick({ ...base, actualWinnerId: 2, config: withTeam, scoringVersion: 2 })).toBe(2);
  });

  it("gives no winner points while the match is undecided", () => {
    expect(scoreBracketMatchPick({ ...base, actualWinnerId: null, config, scoringVersion: 2 })).toBe(0);
  });
});

describe("scoreStandingPick", () => {
  it("rewards the exact rank only", () => {
    expect(scoreStandingPick(2, 2, DEFAULT_PICKEM_SCORING)).toBe(3);
    expect(scoreStandingPick(2, 3, DEFAULT_PICKEM_SCORING)).toBe(0);
    expect(scoreStandingPick(2, null, DEFAULT_PICKEM_SCORING)).toBe(0);
  });
});

describe("scoreGroupMatchPick", () => {
  it("rewards the right winner only", () => {
    expect(scoreGroupMatchPick(1, 1, DEFAULT_PICKEM_SCORING)).toBe(3);
    expect(scoreGroupMatchPick(1, 2, DEFAULT_PICKEM_SCORING)).toBe(0);
    expect(scoreGroupMatchPick(1, null, DEFAULT_PICKEM_SCORING)).toBe(0);
  });

  it("counts a pick on either team of a double forfeit as right", () => {
    expect(scoreGroupMatchPick(1, null, DEFAULT_PICKEM_SCORING, true)).toBe(3);
    expect(scoreGroupMatchPick(2, null, DEFAULT_PICKEM_SCORING, true)).toBe(3);
    expect(isCorrectGroupMatchPick(2, null, true)).toBe(true);
  });
});
