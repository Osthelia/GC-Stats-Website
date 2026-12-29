import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@gc-stats/db/client", () => ({ db: {}, adminDb: {} }));

import { pickDefaultStage } from "./tournament-bracket-data";

const stage = (name: string, startDate: string | null, endDate: string | null) => ({ name, startDate, endDate });

describe("pickDefaultStage", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("picks the stage running today", () => {
    expect(pickDefaultStage([stage("a", "2026-05-01", "2026-05-10"), stage("b", "2026-06-10", "2026-06-20")])?.name).toBe("b");
  });

  it("picks the stage that ended last on a finished tournament, whatever the order", () => {
    expect(pickDefaultStage([stage("playoffs", "2026-05-20", "2026-05-30"), stage("qualifier", "2026-04-01", "2026-04-05")])?.name).toBe("playoffs");
  });

  it("picks the later stage in the order when two ended the same day", () => {
    expect(pickDefaultStage([stage("a", "2026-05-01", "2026-05-10"), stage("b", "2026-05-05", "2026-05-10")])?.name).toBe("b");
  });

  it("falls back to the first stage when none has started", () => {
    expect(pickDefaultStage([stage("a", "2026-07-01", null), stage("b", null, null)])?.name).toBe("a");
  });
});
