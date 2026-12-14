/**
 * GC-Stats - leaderboard-suggestions.test
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { generateDoubleElimination, generateGslGroup, generateSingleElimination, type BracketGraph } from "@osthelia/bracket-engine";
import { connectedBrackets, missingThirdPlaceEdges, suggestPlacements } from "./leaderboard-suggestions";

function fromGraph(graph: BracketGraph) {
  const ids = new Map(graph.matches.map((m, i) => [m.id, i + 1]));
  return {
    matches: graph.matches.map((m) => ({ id: ids.get(m.id)!, hasBye: m.seeds.some((s) => s.source.type === "bye") })),
    edges: graph.edges.map((e) => ({ fromMatchId: ids.get(e.fromMatchId)!, fromResult: e.fromResult, toMatchId: ids.get(e.toMatchId)! })),
  };
}

const places = (graph: BracketGraph) => {
  const { matches, edges } = fromGraph(graph);
  return suggestPlacements(matches, edges)?.map((p) => (p.placement === p.placementTo ? `${p.placement}` : `${p.placement}-${p.placementTo}`));
};

describe("suggestPlacements", () => {
  it("ranks a single elimination bracket by round", () => {
    expect(places(generateSingleElimination({ containerId: "b", entrantCount: 8, bestOf: 3 }))).toEqual(["1", "2", "3-4", "3-4", "5-8", "5-8", "5-8", "5-8"]);
  });

  it("ranks a double elimination bracket through its lower bracket", () => {
    const graph = generateDoubleElimination({
      upperContainerId: "u",
      lowerContainerId: "l",
      grandFinalContainerId: "g",
      entrantCount: 8,
      bestOf: 3,
      grandFinalBestOf: 5,
    });
    expect(places(graph)).toEqual(["1", "2", "3", "4", "5-6", "5-6", "7-8", "7-8"]);
  });

  it("leaves a GSL group out, it has two deciding matches", () => {
    const { matches, edges } = fromGraph(generateGslGroup({ containerId: "g", bestOf: 3, deciderBestOf: 3 }));
    expect(connectedBrackets(matches, edges)).toHaveLength(1);
    expect(suggestPlacements(matches, edges)).toBeNull();
  });

  it("reads a 3rd place match", () => {
    const matches = [1, 2, 3, 4].map((id) => ({ id, hasBye: false }));
    const edges = [
      { fromMatchId: 1, fromResult: "winner" as const, toMatchId: 3 },
      { fromMatchId: 2, fromResult: "winner" as const, toMatchId: 3 },
      { fromMatchId: 1, fromResult: "loser" as const, toMatchId: 4 },
      { fromMatchId: 2, fromResult: "loser" as const, toMatchId: 4 },
    ];
    expect(suggestPlacements(matches, edges)).toEqual([
      { matchId: 3, outcome: "winner", placement: 1, placementTo: 1 },
      { matchId: 3, outcome: "loser", placement: 2, placementTo: 2 },
      { matchId: 4, outcome: "winner", placement: 3, placementTo: 3 },
      { matchId: 4, outcome: "loser", placement: 4, placementTo: 4 },
    ]);
  });
});

describe("missingThirdPlaceEdges", () => {
  const match = (id: number, entrantAId: number | null, entrantBId: number | null, winnerId: number | null) => ({
    id,
    hasBye: false,
    entrantAId,
    entrantBId,
    winnerId,
  });
  const edges = [
    { fromMatchId: 1, fromResult: "winner" as const, toMatchId: 3 },
    { fromMatchId: 2, fromResult: "winner" as const, toMatchId: 3 },
  ];
  const bracket = [match(1, 10, 11, 10), match(2, 12, 13, 12), match(3, 10, 12, 10)];

  it("links the semifinals to a lone match between their losers", () => {
    const links = missingThirdPlaceEdges([...bracket, match(4, 11, 13, 11)], edges);
    expect(links).toEqual([
      { fromMatchId: 1, fromResult: "loser", toMatchId: 4 },
      { fromMatchId: 2, fromResult: "loser", toMatchId: 4 },
    ]);
  });

  it("leaves a lone match between other teams alone", () => {
    expect(missingThirdPlaceEdges([...bracket, match(4, 20, 21, null)], edges)).toEqual([]);
  });
});
