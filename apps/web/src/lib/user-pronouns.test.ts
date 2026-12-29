import { describe, expect, it } from "vitest";
import { pronounLabelKey } from "./user-pronouns";

describe("pronounLabelKey", () => {
  it.each([
    ["she/her", "0"],
    ["he/him", "1"],
    ["they/them", "2"],
    ["They/Them", "2"],
    ["she/they", "3"],
    ["He/they", "4"],
  ])("maps %j to the label %j", (value, key) => {
    expect(pronounLabelKey(value)).toBe(key);
  });

  it("has no label for other text", () => {
    expect(pronounLabelKey("xe/xem")).toBeNull();
    expect(pronounLabelKey("")).toBeNull();
  });
});
