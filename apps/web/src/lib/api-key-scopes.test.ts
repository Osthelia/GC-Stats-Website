import { describe, expect, it } from "vitest";
import { parseApiKeyScopes } from "./api-key-scopes";

describe("parseApiKeyScopes", () => {
  it("accepts no scope and returns granted ones in the canonical order", () => {
    expect(parseApiKeyScopes([], "user")).toEqual([]);
    expect(parseApiKeyScopes(["data-explorer:ask", "data-explorer:query", "data-explorer:ask"], "user")).toEqual(["data-explorer:query", "data-explorer:ask"]);
  });

  it("refuses unknown values and charging organizations without questions", () => {
    expect(parseApiKeyScopes("data-explorer:query", "user")).toBeNull();
    expect(parseApiKeyScopes(["admin"], "user")).toBeNull();
    expect(parseApiKeyScopes(["data-explorer:organizations"], "user")).toBeNull();
  });

  it("only lets the key of an organization run queries", () => {
    expect(parseApiKeyScopes(["data-explorer:query"], "organization")).toEqual(["data-explorer:query"]);
    expect(parseApiKeyScopes(["data-explorer:ask"], "organization")).toBeNull();
  });
});
