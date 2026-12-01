import { describe, expect, it } from "vitest";
import { isValidTimezone, isoToZonedInput, parseIsoInstant, timezoneLabel, zonedInputToIso } from "./datetime-local";

describe("isoToZonedInput", () => {
  it("shows the wall clock of the zone", () => {
    expect(isoToZonedInput("2026-07-01T12:00:00Z", "Europe/Paris")).toBe("2026-07-01T14:00");
    expect(isoToZonedInput("2026-01-01T12:00:00Z", "Europe/Paris")).toBe("2026-01-01T13:00");
  });

  it("returns an empty string for missing or invalid input", () => {
    expect(isoToZonedInput(null, "UTC")).toBe("");
    expect(isoToZonedInput("nope", "UTC")).toBe("");
  });
});

describe("zonedInputToIso", () => {
  it("reads the wall clock in the zone, summer and winter", () => {
    expect(zonedInputToIso("2026-07-01T14:00", "Europe/Paris")).toBe("2026-07-01T12:00:00.000Z");
    expect(zonedInputToIso("2026-01-01T13:00", "Europe/Paris")).toBe("2026-01-01T12:00:00.000Z");
  });

  it("works with a zone behind UTC", () => {
    expect(zonedInputToIso("2026-07-01T08:00", "America/New_York")).toBe("2026-07-01T12:00:00.000Z");
  });

  it("returns null for a malformed value", () => {
    expect(zonedInputToIso("", "UTC")).toBeNull();
    expect(zonedInputToIso("2026-07-01", "UTC")).toBeNull();
  });

  it("round trips with isoToZonedInput", () => {
    const iso = "2026-03-29T00:30:00.000Z";
    expect(zonedInputToIso(isoToZonedInput(iso, "Europe/Paris"), "Europe/Paris")).toBe(iso);
  });
});

describe("parseIsoInstant", () => {
  it("requires an explicit offset", () => {
    expect(parseIsoInstant("2026-07-01T12:00:00Z")?.toISOString()).toBe("2026-07-01T12:00:00.000Z");
    expect(parseIsoInstant("2026-07-01T14:00+02:00")?.toISOString()).toBe("2026-07-01T12:00:00.000Z");
    expect(parseIsoInstant("2026-07-01T12:00")).toBeNull();
  });

  it("rejects garbage and impossible dates", () => {
    expect(parseIsoInstant("hello")).toBeNull();
    expect(parseIsoInstant("2026-13-45T12:00:00Z")).toBeNull();
  });
});

describe("isValidTimezone / timezoneLabel", () => {
  it("validates IANA names", () => {
    expect(isValidTimezone("Europe/Paris")).toBe(true);
    expect(isValidTimezone("Mars/Base")).toBe(false);
  });

  it("builds a readable label", () => {
    const label = timezoneLabel("America/New_York", "en", new Date("2026-01-01T00:00:00Z"));
    expect(label).toContain("America/New York");
    expect(label).toContain("GMT-5");
  });
});
