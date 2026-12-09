import { describe, expect, it } from "vitest";
import { extractPlantInfo } from "./plant";
import type { RiotRoundResultDto } from "./types";

const round = (overrides: Partial<RiotRoundResultDto>) =>
  ({ bombPlanter: null, bombDefuser: null, plantRoundTime: 0, plantSite: "", plantLocation: null, ...overrides }) as RiotRoundResultDto;

describe("extractPlantInfo", () => {
  it("reports an unplanted round", () => {
    expect(extractPlantInfo(round({}))).toEqual({
      planted: false,
      plantSite: null,
      plantX: null,
      plantY: null,
      plantTimeMs: null,
      planterPuuid: null,
      defused: false,
      defuserPuuid: null,
    });
  });

  it("reports a plant with its site, location and time", () => {
    const info = extractPlantInfo(round({ bombPlanter: "p1", plantSite: "A", plantRoundTime: 31000, plantLocation: { x: 10, y: 20 } }));
    expect(info).toMatchObject({ planted: true, plantSite: "A", plantX: 10, plantY: 20, plantTimeMs: 31000, planterPuuid: "p1", defused: false });
  });

  it("reports a defuse", () => {
    expect(extractPlantInfo(round({ bombPlanter: "p1", bombDefuser: "p2" }))).toMatchObject({ defused: true, defuserPuuid: "p2" });
  });

  it("keeps the location null when a plant has none", () => {
    expect(extractPlantInfo(round({ bombPlanter: "p1" }))).toMatchObject({ plantX: null, plantY: null });
  });
});
