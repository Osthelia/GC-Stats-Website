import { DrizzleQueryError } from "drizzle-orm/errors";
import { afterEach, describe, expect, it, vi } from "vitest";

const captureException = vi.hoisted(() => vi.fn());
vi.mock("@sentry/nextjs", () => ({ captureException }));

import { logError } from "./log-error";

describe("logError", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  afterEach(() => vi.clearAllMocks());

  it("logs and sends a database error", () => {
    const error = new DrizzleQueryError("select 1", []);
    logError("[logos] failed (%s)", "team", error);
    expect(log).toHaveBeenCalledWith("[logos] failed (%s)", "team", error);
    expect(captureException).toHaveBeenCalledWith(error);
  });

  it("only logs any other error", () => {
    logError("[deepl] failed", new Error("fetch failed"));
    expect(log).toHaveBeenCalledOnce();
    expect(captureException).not.toHaveBeenCalled();
  });
});
