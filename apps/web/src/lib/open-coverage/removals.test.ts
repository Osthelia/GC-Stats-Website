import { describe, expect, it } from "vitest";
import { removableContainers } from "./removals";

const containers = [
  { id: 1, parentId: null },
  { id: 2, parentId: 1 },
  { id: 3, parentId: 1 },
];

describe("removableContainers", () => {
  it("removes children before their parent", () => {
    expect(removableContainers(containers, new Set(), new Set())).toEqual([2, 3, 1]);
  });

  it("keeps the parent of a group that stays", () => {
    expect(removableContainers(containers, new Set(), new Set([3]))).toEqual([2]);
    expect(removableContainers(containers, new Set([2]), new Set())).toEqual([3]);
  });
});
