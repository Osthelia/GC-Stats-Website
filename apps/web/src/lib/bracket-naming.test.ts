import type { BracketGraph } from "@osthelia/bracket-engine";
import { describe, expect, it } from "vitest";
import { GC_STATS_NAMING_SCHEME, labelBracketTiers } from "./bracket-naming";

describe("GC_STATS_NAMING_SCHEME.tierRoundLabel", () => {
  const label = GC_STATS_NAMING_SCHEME.tierRoundLabel;

  it("names the rounds of an upper tier", () => {
    expect(label("upper", 1, 3)).toBe("Upper Round 1");
    expect(label("upper", 2, 3)).toBe("Upper Semifinals");
    expect(label("upper", 3, 3)).toBe("Upper Final");
  });

  it("has no semifinal outside of the upper tier", () => {
    expect(label("lower", 2, 3)).toBe("Lower Round 2");
    expect(label("lower", 3, 3)).toBe("Lower Final");
    expect(label("middle", 1, 2)).toBe("Middle Round 1");
  });

  it("does not prefix a solo tier", () => {
    expect(label("solo", 1, 2)).toBe("Round 1");
    expect(label("solo", 2, 2)).toBe("Final");
  });

  it("calls a single round a final", () => {
    expect(label("upper", 1, 1)).toBe("Upper Final");
  });
});

describe("labelBracketTiers", () => {
  const graph = {
    matches: [
      { id: "a", containerId: "c1", round: 1, label: "x" },
      { id: "b", containerId: "c1", round: 2, label: "x" },
      { id: "c", containerId: "c2", round: 1, label: "Grand Final" },
    ],
  } as unknown as BracketGraph;

  it("relabels the listed containers by their last round", () => {
    const out = labelBracketTiers(graph, { c1: "lower" });
    expect(out.matches.map((m) => m.label)).toEqual(["Lower Round 1", "Lower Final", "Grand Final"]);
  });

  it("does not mutate the input graph", () => {
    labelBracketTiers(graph, { c1: "upper" });
    expect(graph.matches[0]!.label).toBe("x");
  });
});
