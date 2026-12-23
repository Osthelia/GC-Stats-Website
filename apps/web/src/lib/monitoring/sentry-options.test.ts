import { describe, expect, it } from "vitest";
import { parseSampleRate, PROBE_PATH } from "./sentry-options";

describe("parseSampleRate", () => {
  it("accepts rates above 0 up to 1 only", () => {
    expect(parseSampleRate("0.25")).toBe(0.25);
    for (const raw of [undefined, "", "0", "2", "abc"]) expect(parseSampleRate(raw)).toBeUndefined();
  });
});

describe("PROBE_PATH", () => {
  it("matches the probe transactions only", () => {
    for (const name of ["GET /api/healthz", "GET /api/readyz"]) expect(name).toMatch(PROBE_PATH);
    for (const name of ["GET /api/healthz-report", "GET /api/matches"]) expect(name).not.toMatch(PROBE_PATH);
  });
});
