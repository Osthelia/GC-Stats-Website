import { describe, expect, it } from "vitest";
import { matchTeam, type MatchableTeam } from "./match-team";

const team = (id: number, name: string, extra: Partial<MatchableTeam> = {}): MatchableTeam => ({
  id,
  name,
  shortName: null,
  isActive: true,
  isGhost: false,
  twitter: null,
  ...extra,
});
const parsed = (name: string, twitter: string | null = null) => ({ name, twitter });

describe("matchTeam", () => {
  it("finds a ghost team by name, handle, former name or tag when no public team matches", () => {
    const ghost = team(1, "Night Owls", { isGhost: true, shortName: "NO", twitter: "nightowls" });
    const history = [{ teamId: 1, name: "Day Owls" }];
    const found = { team: { id: 1, name: "Night Owls" }, ambiguous: false };
    for (const text of [parsed("night owls"), parsed("Other", "NightOwls"), parsed("Day Owls"), parsed("NO")])
      expect(matchTeam(text, [ghost], history, new Map())).toEqual(found);
  });

  it("prefers a public team, even on a weaker match", () => {
    const teams = [team(1, "NO", { isGhost: true }), team(2, "Night Owls", { shortName: "NO" })];
    expect(matchTeam(parsed("NO"), teams, [], new Map()).team?.id).toBe(2);
  });

  it("follows the link an admin made, to a ghost team too", () => {
    const teams = [team(1, "Owls GC", { isGhost: true }), team(2, "Owls")];
    expect(matchTeam(parsed("X", "owls"), teams, [], new Map([["@owls", 1]])).team?.id).toBe(1);
  });

  it("is ambiguous when several teams match and none is the only active one", () => {
    const teams = [team(1, "Owls"), team(2, "OWLS"), team(3, "Owls", { isGhost: true })];
    expect(matchTeam(parsed("Owls"), teams, [], new Map())).toEqual({ team: null, ambiguous: true });
    expect(matchTeam(parsed("Owls"), [teams[0]!, { ...teams[1]!, isActive: false }], [], new Map()).team?.id).toBe(1);
  });

  it("finds nothing for an unknown team", () => {
    expect(matchTeam(parsed("New Team"), [team(1, "Owls")], [], new Map())).toEqual({ team: null, ambiguous: false });
  });
});
