import { describe, expect, it } from "vitest";
import { editorSlotSource } from "@/lib/bracket-editor-slots";
import { roundRows } from "@/lib/bracket-editor-layout";

const knownEntrantIds = new Set([10, 11]);
const slot = (input: Partial<Parameters<typeof editorSlotSource>[0]>) =>
  editorSlotSource({ fedByEdge: false, seed: undefined, entrantId: null, knownEntrantIds, ...input });

describe("editorSlotSource", () => {
  it("shows the entrant of an imported match that has no seed", () => {
    expect(slot({ entrantId: 10 })).toEqual({ type: "entrant", entrantId: 10 });
  });

  it("ignores a seed that is not an entrant of the tournament", () => {
    expect(slot({ seed: { sourceType: "seed", sourceRef: { seed: 1 } } })).toEqual({ type: "unset" });
  });

  it("keeps links and byes", () => {
    expect(slot({ fedByEdge: true, entrantId: 10 })).toEqual({ type: "edge" });
    expect(slot({ seed: { sourceType: "bye", sourceRef: {} } })).toEqual({ type: "bye" });
  });
});

describe("roundRows", () => {
  it("keeps pinned rows and fills the free ones by id", () => {
    expect(roundRows([{ id: "30" }, { id: "9", displayOrder: 0 }, { id: "4" }])).toEqual(
      new Map([
        ["9", 0],
        ["4", 1],
        ["30", 2],
      ]),
    );
  });
});
