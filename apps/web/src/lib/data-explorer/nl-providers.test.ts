import { afterEach, describe, expect, it, vi } from "vitest";
import { guardedFetch } from "./guarded-fetch";
import { callModel, checkEndpoint, ModelError } from "./nl-providers";

vi.mock("./guarded-fetch", () => ({ guardedFetch: vi.fn() }));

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

describe("custom endpoint", () => {
  const credentials = { provider: "custom" as const, apiKey: "key", baseUrl: "https://api.example.com/v1", model: "some-model" };
  const answer = (args: unknown) => new Response(JSON.stringify({ choices: [{ message: { tool_calls: [{ function: { arguments: args } }] } }] }));

  it.each(['{"view":"kills"}', { view: "kills" }])("reads the tool call %o through the guarded request", async (args) => {
    vi.mocked(guardedFetch).mockResolvedValue(answer(args));
    const unguarded = vi.fn();
    vi.stubGlobal("fetch", unguarded);
    await expect(callModel(credentials, "system", "question")).resolves.toMatchObject({ input: { view: "kills" }, model: "some-model" });
    expect(vi.mocked(guardedFetch).mock.lastCall?.[0]).toBe("https://api.example.com/v1/chat/completions");
    expect(unguarded).not.toHaveBeenCalled();
  });

  it("refuses a model that answers without a tool call", async () => {
    vi.mocked(guardedFetch).mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: "hi" } }] })));
    await expect(checkEndpoint(credentials)).resolves.toEqual({ ok: false, reason: "modelRefused" });
  });
});
