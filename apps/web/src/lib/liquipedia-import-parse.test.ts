/**
 * GC-Stats - liquipedia-import-parse tests
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { parsePlayerInfobox } from "./liquipedia-import-parse";

const birthDate = (value: string) => parsePlayerInfobox(`{{Infobox player\n|id=Test\n|birth_date=${value}\n}}`)?.birthDate;

describe("player infobox birth date", () => {
  it("reads the written formats", () => {
    expect(birthDate("2001-04-05")).toBe("2001-04-05");
    expect(birthDate("April 5, 2001")).toBe("2001-04-05");
    expect(birthDate("5 April 2001<ref>source</ref>")).toBe("2001-04-05");
  });

  it("ignores partial or impossible dates", () => {
    expect(birthDate("2001")).toBeNull();
    expect(birthDate("2001-??-??")).toBeNull();
    expect(birthDate("February 30, 2001")).toBeNull();
  });
});
