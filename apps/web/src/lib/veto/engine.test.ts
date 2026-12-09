import { describe, expect, it } from "vitest";
import { buildVetoSteps, computeVetoProgress, requiredPoolSize, stepEntrantId, validateVetoAction, type VetoRecord } from "./engine";

const POOL = ["A", "B", "C", "D", "E", "F", "G"];
const ban = (mapName: string): VetoRecord => ({ entrantId: 1, mapName, type: "ban", side: null, sidePickedByEntrantId: null });
const pick = (mapName: string, side: "atk" | "def" | null = null): VetoRecord => ({ entrantId: 1, mapName, type: "pick", side, sidePickedByEntrantId: null });

describe("buildVetoSteps", () => {
  it("bo1 is six bans then the side of the decider", () => {
    const steps = buildVetoSteps(1);
    expect(steps).toHaveLength(7);
    expect(steps.slice(0, 6).every((s) => s.kind === "ban")).toBe(true);
    expect(steps[6]).toEqual({ kind: "side", actor: "first", mapIndex: 0 });
  });

  it("bo3 has four bans and two picks", () => {
    expect(buildVetoSteps(3).filter((s) => s.kind === "pick")).toHaveLength(2);
    expect(buildVetoSteps(3).filter((s) => s.kind === "ban")).toHaveLength(4);
  });

  it("bo5 has four picks and a side for the 5 maps", () => {
    const steps = buildVetoSteps(5);
    expect(steps.filter((s) => s.kind === "pick")).toHaveLength(4);
    expect(steps.filter((s) => s.kind === "side")).toHaveLength(5);
  });
});

describe("requiredPoolSize", () => {
  it.each([1, 3, 5])("bo%d needs 7 maps", (bestOf) => {
    expect(requiredPoolSize(bestOf)).toBe(7);
  });
});

describe("computeVetoProgress", () => {
  it("starts on the first ban with the full pool", () => {
    const progress = computeVetoProgress(3, POOL, []);
    expect(progress).toMatchObject({ stepIndex: 0, remainingMaps: POOL, deciderToAdd: null });
    expect(progress.step).toEqual({ kind: "ban", actor: "first" });
  });

  it("removes used maps from the remaining ones", () => {
    expect(computeVetoProgress(3, POOL, [ban("A")]).remainingMaps).toEqual(POOL.slice(1));
  });

  it("waits for the side after a pick", () => {
    const progress = computeVetoProgress(3, POOL, [ban("A"), ban("B"), pick("C")]);
    expect(progress.step).toEqual({ kind: "side", actor: "second", mapIndex: 0 });
  });

  it("moves on once the side is chosen", () => {
    const progress = computeVetoProgress(3, POOL, [ban("A"), ban("B"), pick("C", "atk")]);
    expect(progress.step).toEqual({ kind: "pick", actor: "second" });
  });

  it("asks for the decider once every ban and pick is done", () => {
    const records = [ban("A"), ban("B"), pick("C", "atk"), pick("D", "def"), ban("E"), ban("F")];
    const progress = computeVetoProgress(3, POOL, records);
    expect(progress.deciderToAdd).toBe("G");
    expect(progress.step).toEqual({ kind: "side", actor: "first", mapIndex: 2 });
  });

  it("is finished when everything is recorded", () => {
    const records: VetoRecord[] = [
      ban("A"),
      ban("B"),
      pick("C", "atk"),
      pick("D", "def"),
      ban("E"),
      ban("F"),
      { entrantId: 1, mapName: "G", type: "decider", side: "atk", sidePickedByEntrantId: 1 },
    ];
    expect(computeVetoProgress(3, POOL, records)).toMatchObject({ stepIndex: null, step: null, deciderToAdd: null });
  });
});

describe("validateVetoAction", () => {
  const progress = computeVetoProgress(3, POOL, []);

  it("accepts a ban on an available map", () => {
    expect(validateVetoAction(progress, { kind: "ban", mapName: "A" })).toBeNull();
  });

  it("refuses a pick while a ban is expected", () => {
    expect(validateVetoAction(progress, { kind: "pick", mapName: "A" })).toBe("wrongStep");
  });

  it("refuses an unavailable map", () => {
    expect(validateVetoAction(progress, { kind: "ban", mapName: "Z" })).toBe("mapUnavailable");
  });

  it("refuses any action when nothing is left", () => {
    expect(validateVetoAction({ ...progress, step: null }, { kind: "ban", mapName: "A" })).toBe("noStep");
  });

  it("validates the side value", () => {
    const sideProgress = computeVetoProgress(3, POOL, [ban("A"), ban("B"), pick("C")]);
    expect(validateVetoAction(sideProgress, { kind: "side", side: "atk" })).toBeNull();
    expect(validateVetoAction(sideProgress, { kind: "side", side: "x" as "atk" })).toBe("invalidSide");
  });
});

describe("stepEntrantId", () => {
  it("maps the actor to the right team", () => {
    expect(stepEntrantId({ kind: "ban", actor: "first" }, 10, 20)).toBe(10);
    expect(stepEntrantId({ kind: "ban", actor: "second" }, 10, 20)).toBe(20);
  });
});
