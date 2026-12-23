import { describe, expect, it } from "vitest";
import { parseBaseUrl, parseModelName } from "./custom-endpoint";

describe("parseBaseUrl", () => {
  it.each(["https://api.example.com/v1", " https://api.example.com/v1/ ", "https://api.example.com/v1/chat/completions", "https://api.example.com/v1/models"])(
    "normalizes %s",
    (value) => expect(parseBaseUrl(value)).toEqual({ ok: true, baseUrl: "https://api.example.com/v1" }),
  );

  it.each([
    ["", "urlRequired"],
    ["nope", "urlInvalid"],
    ["http://api.example.com/v1", "urlNotHttps"],
    ["https://user:pass@api.example.com/v1", "urlCredentials"],
    ["https://localhost/v1", "urlPrivate"],
    ["https://169.254.169.254/v1", "urlPrivate"],
    ["https://[::1]/v1", "urlPrivate"],
    ["https://api.example.com/v1?key=1", "urlInvalid"],
  ])("refuses %s", (value, error) => expect(parseBaseUrl(value)).toEqual({ ok: false, error }));
});

describe("parseModelName", () => {
  it("accepts a namespaced model", () => expect(parseModelName(" meta/llama-3:free ")).toEqual({ ok: true, model: "meta/llama-3:free" }));
  it.each([
    [undefined, "modelRequired"],
    ["two words", "modelFormat"],
    ["a".repeat(201), "modelFormat"],
  ])("refuses %s", (value, error) => expect(parseModelName(value)).toEqual({ ok: false, error }));
});
