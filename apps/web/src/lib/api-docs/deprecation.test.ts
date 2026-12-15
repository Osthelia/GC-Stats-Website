import { describe, expect, it } from "vitest";
import { markDeprecatedPaths } from "./deprecation";

describe("markDeprecatedPaths", () => {
  it("deprecates a path only when a higher version of it exists", () => {
    const paths = {
      "/valorant/v1/matches/{id}": { get: {} },
      "/valorant/v2/matches/{id}": { get: {} },
      "/valorant/v3/matches/{id}": { get: {} },
      "/valorant/v1/players/{id}/agents": { get: {} },
      "/lol/v1/matches/{id}": { get: {} },
    };
    markDeprecatedPaths(paths);
    const replaced = { deprecated: true, "x-replaced-by": "/valorant/v3/matches/{id}" };
    expect(paths["/valorant/v1/matches/{id}"].get).toEqual(replaced);
    expect(paths["/valorant/v2/matches/{id}"].get).toEqual(replaced);
    expect(paths["/valorant/v3/matches/{id}"].get).toEqual({});
    expect(paths["/valorant/v1/players/{id}/agents"].get).toEqual({});
    expect(paths["/lol/v1/matches/{id}"].get).toEqual({});
  });
});
