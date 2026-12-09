import { describe, expect, it } from "vitest";
import { AGENT_ROLES, AGENT_ROLE_BY_AGENT, VALORANT_AGENTS, agentIconUrl, agentSlug } from "./valorant-agents";
import { MAP_UNKNOWN, VALORANT_MAP_POOL, mapSplashHdUrl, mapSplashUrl } from "./valorant-maps";
import { VALORANT_MAP_KEYS, VALORANT_MINIMAPS, isValorantMapKey } from "./valorant-minimaps";

describe("valorant agents", () => {
  it("slugifies KAY/O", () => {
    expect(agentSlug("KAY/O")).toBe("kayo");
    expect(agentIconUrl("Jett")).toBe("https://cdn.osthelia.org/valorant/agents/icon/jett.webp");
  });

  it("gives every agent a role", () => {
    for (const agent of VALORANT_AGENTS) expect(AGENT_ROLES).toContain(AGENT_ROLE_BY_AGENT[agent]);
  });
});

describe("valorant maps", () => {
  it("returns splash urls for the pool", () => {
    expect(mapSplashUrl("Ascent")).toBe("https://cdn.osthelia.org/valorant/maps/icon/ascent.webp");
    expect(mapSplashHdUrl("Ascent")).toBe("https://cdn.osthelia.org/valorant/maps/artwork/ascent.webp");
  });

  it("returns null for unknown, empty or sentinel maps", () => {
    expect(mapSplashUrl(null)).toBeNull();
    expect(mapSplashUrl(MAP_UNKNOWN)).toBeNull();
    expect(mapSplashHdUrl("Nowhere")).toBeNull();
  });

  it("has a tactical minimap for every map of the pool", () => {
    for (const map of VALORANT_MAP_POOL) expect(VALORANT_MINIMAPS[map.toLowerCase()]).toBeDefined();
  });

  it("recognizes map keys only", () => {
    expect(isValorantMapKey("ascent")).toBe(true);
    expect(isValorantMapKey("toString")).toBe(false);
    expect(VALORANT_MAP_KEYS).toContain("haven");
  });
});
