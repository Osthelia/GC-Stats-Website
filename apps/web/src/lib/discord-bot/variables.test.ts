import { describe, expect, it } from "vitest";
import { buildAlertFields, buildAlertImages, formatScore, sampleMatch, type Translate } from "./variables";

const t: Translate = (key, values) => (values ? `${key}:${Object.values(values).join(",")}` : key);

describe("formatScore", () => {
  it("joins both scores and defaults missing ones to 0", () => {
    expect(formatScore(13, 9)).toBe("13 - 9");
    expect(formatScore(null, null)).toBe("0 - 0");
  });

  it("shows a forfeit as FF and an empty slot as BYE", () => {
    expect(formatScore(2, -1)).toBe("2 - FF");
    expect(formatScore(0, -1, false, true)).toBe("0 - BYE");
  });
});

describe("buildAlertFields", () => {
  it("shows W - FF when every map was forfeited, the maps keep their own score", () => {
    const fields = buildAlertFields("finished", { ...sampleMatch("finished"), forfeitWinner: "b" }, t);
    expect(fields).toMatchObject({ score: "FF - W", scoreA: "FF", scoreB: "W", matchScore: "FF - W", "map1.score": "13 - 9" });
  });

  it("describes a finished match", () => {
    const fields = buildAlertFields("finished", sampleMatch("finished"), t);
    expect(fields).toMatchObject({
      "alert.kind": "finished",
      teamA: "Team Alpha",
      teamBShort: "BET",
      score: "1 - 1",
      bestOfShort: "BO3",
      status: "finished",
      "map1.name": "Ascent",
      "map1.score": "13 - 9",
      "map3.score": "",
      "mvp.name": "Kairo",
      "mvpA.acs": "258",
    });
  });

  it("lists only the finished maps in order", () => {
    const fields = buildAlertFields("finished", sampleMatch("finished"), t);
    expect(fields.maps).toBe("Ascent 13 - 9\nHaven 8 - 13");
    expect(fields.mapsInline).toBe("Ascent 13 - 9  ·  Haven 8 - 13");
  });

  it("describes a live match: current map, no mvp", () => {
    const fields = buildAlertFields("live", sampleMatch("live"), t);
    expect(fields).toMatchObject({ status: "live", "currentMap.name": "Sunset", "currentMap.number": "3", "mvp.name": "", mvp: "" });
  });

  it("uses the map scores and mvp for a map alert", () => {
    const match = sampleMatch("finished");
    const map = match.maps[1]!;
    const fields = buildAlertFields("map", match, t, map);
    expect(fields).toMatchObject({
      score: "8 - 13",
      scoreA: "8",
      scoreB: "13",
      map: "Haven",
      "mvp.name": "Kairo",
      status: "mapFinished:2",
      matchScore: "1 - 1",
    });
  });

  it("labels the vetos with the team, map and side", () => {
    const fields = buildAlertFields("finished", sampleMatch("finished"), t);
    expect(fields["veto1.team"]).toBe("Team Alpha");
    expect(fields["veto1.action"]).toBe("actionBan");
    expect(fields["veto3.side"]).toBe("sideAttack");
    expect(fields["veto7.team"]).toBe("");
    expect(fields["veto7.action"]).toBe("actionDecider");
    expect(fields.vetos!.split("  ·  ")).toHaveLength(7);
    expect(fields.vetos).toContain("vetoDecider:Sunset");
  });

  it("leaves slots empty when there is no map or veto", () => {
    const fields = buildAlertFields("finished", { ...sampleMatch("finished"), maps: [], vetos: [] }, t);
    expect(fields["map1.name"]).toBe("");
    expect(fields["veto1.map"]).toBe("");
    expect(fields.maps).toBe("");
  });
});

describe("buildAlertImages", () => {
  it("keeps the CDN splash art as is", () => {
    const images = buildAlertImages("finished", sampleMatch("finished"), undefined, "https://x.test");
    expect(images.map1).toBe("https://cdn.osthelia.org/valorant/maps/icon/ascent.webp");
    expect(images.map4).toBeNull();
    expect(images.veto7).toBe("https://cdn.osthelia.org/valorant/maps/icon/sunset.webp");
  });

  it("falls back to the agent icon when the mvp has no picture", () => {
    const images = buildAlertImages("finished", sampleMatch("finished"), undefined, "");
    expect(images.mvp).toBe("https://cdn.osthelia.org/valorant/agents/icon/reyna.webp");
    expect(images.mvpAgent).toBe("https://cdn.osthelia.org/valorant/agents/icon/reyna.webp");
  });

  it("uses the HD splash of the current map of a live match", () => {
    expect(buildAlertImages("live", sampleMatch("live"), undefined, "").mapCurrent).toBe("https://cdn.osthelia.org/valorant/maps/artwork/sunset.webp");
  });

  it("has no mvp image for a live match", () => {
    expect(buildAlertImages("live", sampleMatch("live"), undefined, "").mvp).toBeNull();
  });
});
