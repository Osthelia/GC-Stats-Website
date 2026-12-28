import { describe, expect, it } from "vitest";
import { buildExplainerCases, type ExplainerGrant, type ExplainerMember } from "./access-explainer";

const member = (personId: number, linkedUserId: string | null, isCurrent = true): ExplainerMember => ({
  personId,
  handle: `person${personId}`,
  role: "caster",
  isCurrent,
  linkedUserId,
  linkedUsername: linkedUserId,
  game: "valorant",
});
const grant = (userId: string): ExplainerGrant => ({ userId, username: userId, isOwner: false, roleNames: ["Writer"] });

describe("buildExplainerCases", () => {
  it("returns one case per situation, the unclear ones first", () => {
    const cases = buildExplainerCases([member(1, "a"), member(2, "b"), member(3, null), member(4, null)], [grant("a"), grant("z")]);
    expect(cases.map((c) => [c.situation, c.name])).toEqual([
      ["noAccount", "person3"],
      ["noAccess", "person2"],
      ["both", "person1"],
      ["accessOnly", "z"],
    ]);
  });

  it("treats a past member holding an access as access only", () => {
    expect(buildExplainerCases([member(1, "a", false)], [grant("a")]).map((c) => c.situation)).toEqual(["accessOnly"]);
  });

  it("returns nothing for an empty organization", () => {
    expect(buildExplainerCases([], [])).toEqual([]);
  });
});
