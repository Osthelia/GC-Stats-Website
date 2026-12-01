import { describe, expect, it } from "vitest";
import {
  mapCompletedBadgeClass,
  matchStatusBadgeClass,
  stageContainerStatusBadgeClass,
  tournamentActiveBadgeClass,
  tournamentStatusBadgeClass,
} from "./status-colors";

const RED = "bg-red-500/10 text-red-400";
const GREEN = "bg-green-500/10 text-green-400";
const GRAY = "bg-white/5 text-gray-400";

describe("status badge classes", () => {
  it("tournament status", () => {
    expect([tournamentStatusBadgeClass("live"), tournamentStatusBadgeClass("finished"), tournamentStatusBadgeClass("upcoming")]).toEqual([RED, GRAY, GREEN]);
  });

  it("tournament active flag", () => {
    expect([tournamentActiveBadgeClass(true), tournamentActiveBadgeClass(false)]).toEqual([GREEN, RED]);
  });

  it("match status", () => {
    expect([matchStatusBadgeClass("live"), matchStatusBadgeClass("completed"), matchStatusBadgeClass("pending")]).toEqual([RED, GRAY, GREEN]);
  });

  it("stage container status", () => {
    expect([stageContainerStatusBadgeClass("active"), stageContainerStatusBadgeClass("completed"), stageContainerStatusBadgeClass("pending")]).toEqual([
      RED,
      GRAY,
      GREEN,
    ]);
  });

  it("map completion", () => {
    expect([mapCompletedBadgeClass(true), mapCompletedBadgeClass(false)]).toEqual([GRAY, GREEN]);
  });
});
