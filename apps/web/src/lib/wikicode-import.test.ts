import { describe, expect, it } from "vitest";
import { findRepeatedMatchId, parseMapTemplates } from "@/lib/wikicode-import";

const wikicode = (...ids: string[]) => ids.map((id, i) => `|map${i + 1}={{ApiMap|matchid=${id}}}`).join("\n");

describe("findRepeatedMatchId", () => {
  it("returns every map sharing a match id", () => {
    expect(findRepeatedMatchId(parseMapTemplates(wikicode("a", "b", "a")), 3)).toEqual({ matchId: "a", orders: [1, 3] });
  });

  it("ignores empty ids", () => {
    expect(findRepeatedMatchId(parseMapTemplates(wikicode("a", "", "")), 3)).toBeNull();
  });

  it("ignores maps that are not played", () => {
    expect(findRepeatedMatchId(parseMapTemplates(wikicode("a", "b", "a")), 2)).toBeNull();
  });
});
