/**
 * GC-Stats - parse.test
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { parseRosterText } from "./parse";

const single = (text: string) => parseRosterText(text, "single").teams[0]?.members ?? [];

describe("parseRosterText", () => {
  it("reads a tweet with flags, roles and a sentence", () => {
    const parsed = parseRosterText("Introducing our Valorant roster! 🔥\n\n🇫🇷 @alpha (IGL)\n🇧🇪 @bravo\n\nHead Coach: @charlie\n#VCT #GameChangers", "single");
    expect(parsed.teams[0]!.members.map((m) => [m.twitter, m.role])).toEqual([
      ["alpha", "player-igl"],
      ["bravo", "player"],
      ["charlie", "coach"],
    ]);
    expect(parsed.ignored).toEqual(["Introducing our Valorant roster!"]);
  });

  it.each([
    ["@foo (C)", "coach"],
    ["@foo (AC)", "assistant coach"],
    ["@foo [M]", "manager"],
    ["C: @foo", "coach"],
    ["AC | @foo", "assistant coach"],
    ["@foo - M", "manager"],
    ["C @foo", "coach"],
    ["@foo Coach", "coach"],
    ["@foo (Coach / Sub)", "coach"],
    ["@foo (stand-in)", "stand_in"],
  ])("reads the role of %s", (line, role) => {
    expect(single(line)).toEqual([expect.objectContaining({ twitter: "foo", role })]);
  });

  it("does not read a lower case letter as a role", () => {
    expect(single("m @foo")[0]).toMatchObject({ twitter: "foo", role: "player" });
  });

  it("applies a section heading to the lines below", () => {
    expect(single("Players:\nalpha\n\nStaff:\nbravo").map((m) => [m.name, m.role])).toEqual([
      ["alpha", "player"],
      ["bravo", "coach"],
    ]);
  });

  it("reads Riot IDs with spaces and leaves hashtags alone", () => {
    expect(single("Some Name#EUW1\nalpha | bravo#1234 (C)")).toEqual([
      expect.objectContaining({ riotId: "Some Name#EUW1", role: "player" }),
      expect.objectContaining({ riotId: "bravo#1234", name: "alpha", role: "coach" }),
    ]);
    expect(single("@foo #VCT")[0]).toMatchObject({ riotId: null, twitter: "foo" });
  });

  it("reads profile links, comma lists and quoted nicknames", () => {
    expect(single("https://x.com/alpha?s=20")[0]).toMatchObject({ twitter: "alpha" });
    expect(single("alpha, bravo, charlie").map((m) => m.name)).toEqual(["alpha", "bravo", "charlie"]);
    expect(single('Jane "zulu" Doe')[0]).toMatchObject({ name: "zulu" });
  });

  it("reads a comma list longer than a name", () => {
    expect(single("alpha, bravo, charlie, delta, echo").map((m) => m.name)).toEqual(["alpha", "bravo", "charlie", "delta", "echo"]);
  });

  it("keeps hyphenated names that look like a role", () => {
    expect(single("Sub-Zero#EUW1")).toEqual([expect.objectContaining({ riotId: "Sub-Zero#EUW1", role: "player" })]);
    expect(single("Coach-K")).toEqual([expect.objectContaining({ name: "Coach-K", role: "player" })]);
  });

  it("reads a role written under the name", () => {
    const text = "NOUVEAU MIX GC 🌹\n\n🇵🇱 @alpha\n \n🇫🇮 @bravo\n (sub)\n\n🇬🇧 @charlie\n (C)\n🇫🇷 @delta\n (M)\n🇪🇸 @echo\n (AC)\n\n#WIN 🌹";
    expect(single(text).map((m) => [m.twitter, m.role])).toEqual([
      ["alpha", "player"],
      ["bravo", "sub"],
      ["charlie", "coach"],
      ["delta", "manager"],
      ["echo", "assistant coach"],
    ]);
  });

  it.each([
    ["@foo (remplaçante)", "sub"],
    ["@foo (coach adjoint)", "assistant coach"],
    ["Coach assistant : @foo", "assistant coach"],
  ])("reads the French role of %s", (line, role) => {
    expect(single(line)).toEqual([expect.objectContaining({ twitter: "foo", role })]);
  });

  it("splits one block per team", () => {
    const { teams } = parseRosterText("Team One (@teamone)\nalpha#111\nbravo#222\n\nTeam Two\ncharlie#333", "multi");
    expect(teams.map((t) => [t.name, t.twitter, t.members.length])).toEqual([
      ["Team One", "teamone", 2],
      ["Team Two", null, 1],
    ]);
  });

  it("reads a plain list of teams", () => {
    const { teams } = parseRosterText("1. Team One\n2. Team Two\n2. Team Two", "teams");
    expect(teams.map((t) => t.name)).toEqual(["Team One", "Team Two"]);
  });
});
