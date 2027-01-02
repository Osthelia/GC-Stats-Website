import { describe, expect, it } from "vitest";
import { lanesForRole, rosterLanesError } from "@/lib/roster-roles";

describe("lanesForRole", () => {
  it("keeps only the latest selected lane for a player", () => {
    expect(lanesForRole("player", ["BOTTOM", "TOP"])).toEqual(["TOP"]);
    expect(lanesForRole("player", [])).toEqual([]);
  });

  it("keeps all lanes for a sub", () => {
    expect(lanesForRole("sub", ["BOTTOM", "TOP"])).toEqual(["BOTTOM", "TOP"]);
  });
});

describe("rosterLanesError", () => {
  it("allows several lanes for a sub only", () => {
    expect(rosterLanesError("sub", ["TOP", "MIDDLE"])).toBeNull();
    expect(rosterLanesError("player", ["TOP", "MIDDLE"])).toBe("severalLanes");
    expect(rosterLanesError("player", ["TOP"])).toBeNull();
    expect(rosterLanesError("player", [])).toBeNull();
  });

  it("ignores the number of lanes for a role without lanes, they are dropped on save", () => {
    expect(rosterLanesError("coach", ["TOP", "MIDDLE"])).toBeNull();
  });

  it("refuses anything that is not a lane", () => {
    expect(rosterLanesError("sub", ["NOPE"])).toBe("invalidLane");
  });
});
