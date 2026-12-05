import { describe, expect, it } from "vitest";
import { defaultPickemScoring, isCorrectGroupMatchPick, scoreGroupMatchPick } from "./scoring";

describe("scoreGroupMatchPick", () => {
  const config = { ...defaultPickemScoring(2), groupMatchPoints: 3 };

  it("rewards the right winner only", () => {
    expect(scoreGroupMatchPick(1, 1, config)).toBe(3);
    expect(scoreGroupMatchPick(2, 1, config)).toBe(0);
    expect(scoreGroupMatchPick(1, null, config)).toBe(0);
  });

  it("counts a pick on either team of a double forfeit as right", () => {
    expect(scoreGroupMatchPick(1, null, config, true)).toBe(3);
    expect(scoreGroupMatchPick(2, null, config, true)).toBe(3);
    expect(isCorrectGroupMatchPick(2, null, true)).toBe(true);
  });
});
