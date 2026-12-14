import { describe, expect, it } from "vitest";
import { buildPovCandidates, type PovCandidateSources } from "./player-pov-candidates";

const sources: PovCandidateSources = {
  entrants: [{ id: 1, teamId: 10 }],
  lockedMembers: [],
  currentMembers: [
    { teamId: 10, personId: 100 },
    { teamId: 99, personId: 101 },
  ],
  teamTwitch: new Map([[10, "https://twitch.tv/TeamChannel"]]),
  personTwitch: new Map([
    [100, "https://www.twitch.tv/current"],
    [101, "https://twitch.tv/otherteam"],
    [102, "https://twitch.tv/locked"],
  ]),
};

const logins = (input: PovCandidateSources) => (buildPovCandidates(input).get(1) ?? []).map((c) => c.login);

describe("buildPovCandidates", () => {
  it("uses the current team roster without a locked roster", () => {
    expect(logins(sources)).toEqual(["teamchannel", "current"]);
  });

  it("uses only the locked roster when there is one", () => {
    expect(logins({ ...sources, lockedMembers: [{ entrantId: 1, personId: 102 }] })).toEqual(["teamchannel", "locked"]);
  });

  it("keeps one entry per login, the team channel first", () => {
    const shared = { ...sources, personTwitch: new Map([[100, "twitch.tv/teamchannel"]]) };
    expect(buildPovCandidates(shared).get(1)).toEqual([{ login: "teamchannel", entrantId: 1, personId: null }]);
  });
});
