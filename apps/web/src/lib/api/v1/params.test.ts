import { describe, expect, it, vi } from "vitest";

vi.mock("./handler", () => ({
  ApiV1Error: class ApiV1Error extends Error {
    constructor(
      public status: number,
      message: string,
    ) {
      super(message);
    }
  },
}));

import {
  escapeLike,
  exclusiveUpperBound,
  parseDateParam,
  parseMapsFilter,
  parseMatchHistoryFilter,
  parsePathId,
  parsePositiveIntParam,
  parseStatsFilter,
} from "./params";

const qs = (query: string) => new URLSearchParams(query);

describe("escapeLike", () => {
  it("escapes LIKE wildcards and backslashes", () => {
    expect(escapeLike("50%_off\\")).toBe("50\\%\\_off\\\\");
  });

  it("leaves plain text untouched", () => {
    expect(escapeLike("abc")).toBe("abc");
  });
});

describe("parsePathId", () => {
  it("accepts a positive integer", () => {
    expect(parsePathId("42")).toBe(42);
  });

  it.each(["0", "-1", "1.5", "abc"])("rejects %j with a 400", (raw) => {
    expect(() => parsePathId(raw, "team")).toThrow(expect.objectContaining({ status: 400, message: expect.stringContaining('"team"') }));
  });
});

describe("parseDateParam", () => {
  it("returns undefined when absent", () => {
    expect(parseDateParam(qs(""), "from")).toBeUndefined();
  });

  it("accepts YYYY-MM-DD", () => {
    expect(parseDateParam(qs("from=2026-01-31"), "from")).toBe("2026-01-31");
  });

  it("rejects any other format", () => {
    expect(() => parseDateParam(qs("from=31/01/2026"), "from")).toThrow(expect.objectContaining({ status: 400 }));
  });
});

describe("exclusiveUpperBound", () => {
  it("returns the next day at midnight UTC", () => {
    expect(exclusiveUpperBound("2026-01-31").toISOString()).toBe("2026-02-01T00:00:00.000Z");
  });

  it("rolls over a year", () => {
    expect(exclusiveUpperBound("2025-12-31").toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });
});

describe("parsePositiveIntParam", () => {
  it("returns undefined when absent", () => {
    expect(parsePositiveIntParam(qs(""), "page")).toBeUndefined();
  });

  it("parses a positive integer", () => {
    expect(parsePositiveIntParam(qs("page=3"), "page")).toBe(3);
  });

  it.each(["0", "-2", "1.2", "x"])("rejects %j", (raw) => {
    expect(() => parsePositiveIntParam(qs(`page=${raw}`), "page")).toThrow(expect.objectContaining({ status: 400 }));
  });
});

describe("filters", () => {
  it("parseMapsFilter reads dates and tournament", () => {
    expect(parseMapsFilter(qs("from=2026-01-01&to=2026-02-01&tournament_id=7"))).toEqual({ from: "2026-01-01", to: "2026-02-01", tournamentId: 7 });
  });

  it("parseStatsFilter trims the agent and drops an empty one", () => {
    expect(parseStatsFilter(qs("agent=%20Jett%20")).agent).toBe("Jett");
    expect(parseStatsFilter(qs("agent=%20")).agent).toBeUndefined();
  });

  it("parseMatchHistoryFilter defaults the pagination", () => {
    expect(parseMatchHistoryFilter(qs(""))).toMatchObject({ page: 1, perPage: 20 });
  });

  it("parseMatchHistoryFilter caps per_page at 50", () => {
    expect(parseMatchHistoryFilter(qs("per_page=500")).perPage).toBe(50);
  });

  it("parseMatchHistoryFilter validates the status", () => {
    expect(parseMatchHistoryFilter(qs("status=live")).status).toBe("live");
    expect(() => parseMatchHistoryFilter(qs("status=nope"))).toThrow(expect.objectContaining({ status: 400 }));
  });
});
