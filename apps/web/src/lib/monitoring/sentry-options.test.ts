import { describe, expect, it } from "vitest";
import { parseSampleRate, PROBE_PATH, sentryOptions, stripConsoleBreadcrumb, stripQueryParams } from "./sentry-options";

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

describe("stripQueryParams", () => {
  it("removes the values of a failed query only", () => {
    const event = { exception: { values: [{ value: "Failed query: select $1\nparams: a@b.c\nsecond line" }, { value: "Other\nparams: kept" }] } };
    expect(stripQueryParams(event).exception.values.map((v) => v.value)).toEqual(["Failed query: select $1", "Other\nparams: kept"]);
  });
});

describe("stripConsoleBreadcrumb", () => {
  it("removes query values and raw arguments from console output only", () => {
    const message = "[job] failed Error: Failed query: select $1\nparams: a@b.c";
    const breadcrumb = stripConsoleBreadcrumb({ category: "console", message, data: { logger: "console", arguments: [{ params: ["a@b.c"] }] } });
    expect(breadcrumb.message).toBe("[job] failed Error: Failed query: select $1");
    expect(JSON.stringify(breadcrumb)).not.toContain("a@b.c");
    const click = { category: "ui.click", message: "button" };
    expect(stripConsoleBreadcrumb(click)).toBe(click);
  });

  it("is part of the options", () => {
    expect(sentryOptions({ dsn: "x" }).beforeBreadcrumb).toBe(stripConsoleBreadcrumb);
  });
});
