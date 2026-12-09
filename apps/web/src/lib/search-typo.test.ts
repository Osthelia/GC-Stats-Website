import { describe, expect, it } from "vitest";
import { stripAccents, stripSpecialChars, typoVariants } from "./search-typo";

describe("stripAccents", () => {
  it("removes accents and expands the eszett", () => {
    expect(stripAccents("éléphant à Noël çà")).toBe("elephant a Noel ca");
    expect(stripAccents("straße")).toBe("strasse");
  });
});

describe("stripSpecialChars", () => {
  it("keeps lower case letters and digits only", () => {
    expect(stripSpecialChars("Re//make")).toBe("remake");
    expect(stripSpecialChars("G2 Gozen")).toBe("g2gozen");
  });
});

describe("typoVariants", () => {
  it("always starts with the accent stripped term", () => {
    expect(typoVariants("café")[0]).toBe("cafe");
  });

  it("adds phonetic variants", () => {
    expect(typoVariants("kyle")).toEqual(expect.arrayContaining(["kyle", "cyle", "kile"]));
    expect(typoVariants("phil")).toContain("fil");
  });

  it("collapses doubled letters", () => {
    expect(typoVariants("matt")).toContain("mat");
  });

  it("has no duplicates", () => {
    const variants = typoVariants("zzz");
    expect(new Set(variants).size).toBe(variants.length);
  });
});
