import { afterEach, describe, expect, it, vi } from "vitest";
import { callModel, ModelError } from "./nl-providers";

// The provider is faked: no model is ever called.
async function failure(status: number, body: object): Promise<ModelError> {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));
  const error = await callModel({ provider: "openai", apiKey: "key" }, "system", "question").catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ModelError);
  return error as ModelError;
}

afterEach(() => vi.unstubAllGlobals());

describe("exhausted keys", () => {
  it.each([
    [429, { error: { code: "insufficient_quota" } }],
    [400, { error: { code: "billing_hard_limit_reached" } }],
    [402, { error: { type: "billing_error" } }],
    [400, { error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } }],
    [400, { error: { type: "invalid_request_error", message: "You have reached your specified API usage limits." } }],
  ])("detects %i %o", async (status, body) => {
    const error = await failure(status, body);
    expect(error.exhausted).toBe(true);
    expect(error.reached).toBe(false);
  });

  it.each([
    [429, { error: { type: "rate_limit_error", message: "Too many requests" } }],
    [401, { error: { type: "authentication_error" } }],
    [500, { error: { message: "insufficient_quota" } }],
  ])("ignores %i %o", async (status, body) => {
    expect((await failure(status, body)).exhausted).toBe(false);
  });
});
