import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reloadOnChunkError } from "./chunk-reload";

const chunkError = new Error("Failed to load chunk /_next/static/chunks/a.js from module 1");

describe("reloadOnChunkError", () => {
  const reload = vi.fn();
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", { location: { reload } });
    vi.stubGlobal("sessionStorage", { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    reload.mockClear();
  });

  it("reloads once, then lets the error through", () => {
    expect(reloadOnChunkError(chunkError, 100_000)).toBe(true);
    expect(reloadOnChunkError(chunkError, 101_000)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("ignores other errors", () => {
    expect(reloadOnChunkError(new Error("boom"), 100_000)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
