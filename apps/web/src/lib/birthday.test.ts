import { describe, expect, it } from "vitest";
import { ageOn, birthDateError, isBirthday, todayIn } from "./birthday";

const day = (value: string) => new Date(`${value}T12:00:00Z`);

describe("ageOn", () => {
  it("counts a year only once the birthday is reached", () => {
    expect(ageOn("2000-06-15", day("2026-06-14"))).toBe(25);
    expect(ageOn("2000-06-15", day("2026-06-15"))).toBe(26);
  });
});

describe("isBirthday", () => {
  it("celebrates February 29th on the 28th outside leap years", () => {
    expect(isBirthday("2004-02-29", day("2026-02-28"))).toBe(true);
    expect(isBirthday("2004-02-29", day("2028-02-28"))).toBe(false);
    expect(isBirthday("2004-02-29", day("2028-02-29"))).toBe(true);
    expect(ageOn("2004-02-29", day("2026-02-28"))).toBe(22);
  });
});

describe("todayIn", () => {
  it("follows the calendar of the time zone", () => {
    const lateUtc = new Date("2026-06-14T23:30:00Z");
    expect(isBirthday("2000-06-15", todayIn("Europe/Paris", lateUtc))).toBe(true);
    expect(isBirthday("2000-06-15", todayIn("America/New_York", lateUtc))).toBe(false);
  });
});

describe("birthDateError", () => {
  it("names what is wrong", () => {
    const now = day("2026-01-01");
    expect(birthDateError("2001-02-30", now)).toBe("invalidDate");
    expect(birthDateError("2026-01-02", now)).toBe("birthDateFuture");
    expect(birthDateError("1899-12-31", now)).toBe("birthDateTooOld");
    expect(birthDateError("2001-02-28", now)).toBeNull();
  });
});
