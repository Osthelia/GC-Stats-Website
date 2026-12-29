import { describe, expect, it } from "vitest";
import {
  closeRange,
  dayBefore,
  displayMonthYear,
  isRangeOrderInvalid,
  isUnknownDate,
  monthYear,
  openRangeFrom,
  rangeIsOpen,
  rangeLower,
  rangeUpper,
  utcDayPeriod,
} from "./daterange";

describe("rangeLower / rangeUpper", () => {
  it("reads both bounds of a closed range", () => {
    expect(rangeLower("[2024-01-01,2025-01-01)")).toBe("2024-01-01");
    expect(rangeUpper("[2024-01-01,2025-01-01)")).toBe("2025-01-01");
  });

  it("strips the quotes of timestamp bounds", () => {
    expect(rangeLower('["2024-01-01 00:00:00+00",)')).toBe("2024-01-01 00:00:00+00");
    expect(rangeUpper('(,"2025-01-01 00:00:00+00")')).toBe("2025-01-01 00:00:00+00");
  });

  it("builds a UTC day period with unbounded sides", () => {
    expect(utcDayPeriod("2024-01-01", null)).toBe("[2024-01-01 00:00:00+00,)");
    expect(utcDayPeriod("", "2025-01-01")).toBe("[,2025-01-01 00:00:00+00)");
  });

  it("returns null for an open upper bound", () => {
    expect(rangeUpper("[2024-01-01,)")).toBeNull();
  });

  it("returns null for an open lower bound", () => {
    expect(rangeLower("(,2025-01-01)")).toBeNull();
  });

  it("treats the empty range as the unknown date sentinel", () => {
    expect(rangeLower("empty")).toBe("1900-01-01");
    expect(rangeUpper("empty")).toBe("1900-01-01");
  });
});

describe("rangeIsOpen", () => {
  it("is open without an upper bound", () => {
    expect(rangeIsOpen("[2024-01-01,)")).toBe(true);
    expect(rangeIsOpen("[2024-01-01,2025-01-01)")).toBe(false);
  });
});

describe("openRangeFrom / closeRange", () => {
  it("builds an open range", () => {
    expect(openRangeFrom("2024-03-01")).toBe("[2024-03-01,)");
  });

  it("closes an open range and keeps the lower bound", () => {
    expect(closeRange("[2024-01-01,)", "2025-01-01")).toBe("[2024-01-01,2025-01-01)");
  });

  it("never closes before the lower bound", () => {
    expect(closeRange("[2024-06-01,)", "2024-01-01")).toBe("[2024-06-01,2024-06-01)");
  });
});

describe("isUnknownDate", () => {
  it("only matches the sentinel", () => {
    expect(isUnknownDate("1900-01-01")).toBe(true);
    expect(isUnknownDate("2024-01-01")).toBe(false);
    expect(isUnknownDate(null)).toBe(false);
  });
});

describe("isRangeOrderInvalid", () => {
  it("accepts an open range", () => {
    expect(isRangeOrderInvalid("2024-01-01", null)).toBe(false);
  });

  it("refuses an end that is not after the start", () => {
    expect(isRangeOrderInvalid("2024-01-01", "2024-01-01")).toBe(true);
    expect(isRangeOrderInvalid("2024-02-01", "2024-01-01")).toBe(true);
    expect(isRangeOrderInvalid("2024-01-01", "2024-01-02")).toBe(false);
  });

  it("accepts both bounds unknown", () => {
    expect(isRangeOrderInvalid("1900-01-01", "1900-01-01")).toBe(false);
  });
});

describe("dayBefore", () => {
  it("steps back over month and year boundaries", () => {
    expect(dayBefore("2024-03-01")).toBe("2024-02-29");
    expect(dayBefore("2025-01-01")).toBe("2024-12-31");
  });

  it("only reads the day of a timestamp bound", () => {
    expect(dayBefore("2024-05-02 00:00:00+00")).toBe("2024-05-01");
  });
});

describe("monthYear / displayMonthYear", () => {
  it("formats as MM/YYYY", () => {
    expect(monthYear("2024-01-15")).toBe("01/2024");
    expect(monthYear(null)).toBeNull();
  });

  it("shows the unknown label, a date or a dash", () => {
    expect(displayMonthYear("1900-01-01", "Unknown")).toBe("Unknown");
    expect(displayMonthYear("2024-05-01", "Unknown")).toBe("05/2024");
    expect(displayMonthYear(null, "Unknown")).toBe("-");
  });
});
