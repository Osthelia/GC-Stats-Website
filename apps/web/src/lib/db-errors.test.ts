import { describe, expect, it } from "vitest";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { isDatabaseError, isUniqueViolation } from "./db-errors";

describe("isUniqueViolation", () => {
  it("matches the code and constraint on the error itself", () => {
    expect(isUniqueViolation({ code: "23505", constraint: "a_pkey" }, "a_pkey")).toBe(true);
  });

  it("finds them on a wrapped cause", () => {
    expect(isUniqueViolation(new Error("Failed query", { cause: { code: "23505", constraint: "a_pkey" } }), "a_pkey")).toBe(true);
  });

  it("refuses another constraint", () => {
    expect(isUniqueViolation({ code: "23505", constraint: "b_pkey" }, "a_pkey")).toBe(false);
  });

  it("refuses another kind of error, such as a check violation or a dropped connection", () => {
    expect(isUniqueViolation({ code: "23514", constraint: "a_pkey" }, "a_pkey")).toBe(false);
    expect(isUniqueViolation(new Error("Connection terminated"), "a_pkey")).toBe(false);
    expect(isUniqueViolation(null, "a_pkey")).toBe(false);
  });
});

describe("isDatabaseError", () => {
  it("accepts a failed query and an error raised by Postgres", () => {
    expect(isDatabaseError(new DrizzleQueryError("select 1", [], new Error("Connection terminated")))).toBe(true);
    expect(isDatabaseError(Object.assign(new Error("deadlock detected"), { code: "40P01", severity: "ERROR" }))).toBe(true);
    expect(isDatabaseError(new Error("Save failed", { cause: new DrizzleQueryError("select 1", []) }))).toBe(true);
  });

  it("rejects everything else", () => {
    expect(isDatabaseError(Object.assign(new Error("write EPIPE"), { code: "EPIPE" }))).toBe(false);
    expect(isDatabaseError(new Error("fetch failed"))).toBe(false);
    expect(isDatabaseError("text")).toBe(false);
    expect(isDatabaseError(null)).toBe(false);
  });
});
