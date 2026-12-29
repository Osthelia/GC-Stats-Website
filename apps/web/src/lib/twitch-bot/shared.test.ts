/**
 * GC-Stats - shared tests
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import {
  checkPrefix,
  checkText,
  CUSTOM_COMMAND_VARIABLES,
  defaultCommandSettings,
  matchesNeeded,
  parseBuiltinCommand,
  parseChatCommand,
  renderText,
  resolveCommands,
  toChatMessage,
  TWITCH_BOT_LIMITS,
} from "./shared";

describe("parseChatCommand", () => {
  it("reads the command after the prefix", () => {
    expect(parseChatCommand("  !Team please", "!")).toBe("team");
    expect(parseChatCommand("gc:match", "gc:")).toBe("match");
  });
  it("ignores other messages", () => {
    expect(parseChatCommand("team", "!")).toBeNull();
    expect(parseChatCommand("!", "!")).toBeNull();
  });
});

describe("renderText", () => {
  it("replaces known variables only", () => {
    expect(renderText("{team} {nope} {toString}", { team: "GCS" })).toBe("GCS {nope} {toString}");
  });
  it("does not expand variables found inside values", () => {
    expect(renderText("{a}", { a: "{b}", b: "x" })).toBe("{b}");
  });
});

describe("toChatMessage", () => {
  it("makes one line within the Twitch limit", () => {
    expect(toChatMessage("a\n b")).toBe("a b");
    expect([...toChatMessage("é".repeat(900))]).toHaveLength(TWITCH_BOT_LIMITS.message);
  });
});

describe("match variables", () => {
  it("accepts numbered match variables within range", () => {
    expect(checkText("{nextmatch1-shortresult} {lastmatch5-score}", CUSTOM_COMMAND_VARIABLES)).toBeNull();
    expect(checkText("{nextmatch6-score}", CUSTOM_COMMAND_VARIABLES)).toEqual({ code: "unknownVariable", variable: "nextmatch6-score" });
    expect(renderText("{lastmatch1-score}", { "lastmatch1-score": "2 - 1" })).toBe("2 - 1");
  });
  it("counts the matches to load", () => {
    expect(matchesNeeded("{lastmatch3-opponent} {lastmatch1-score} {team} {nextmatch9-score}")).toEqual({ nextmatch: 0, lastmatch: 3 });
  });
});

describe("validation", () => {
  it("rejects unknown variables", () => {
    expect(checkText("{team} {oops}", ["team"])).toEqual({ code: "unknownVariable", variable: "oops" });
  });
  it("rejects prefixes Twitch would take for itself", () => {
    expect(checkPrefix("/")?.code).toBe("invalid");
    expect(checkPrefix("! !")?.code).toBe("invalid");
    expect(checkPrefix("?")).toBeNull();
  });
  it("returns one error per invalid field", () => {
    const result = parseBuiltinCommand("results", { name: "Last", count: 9, enabled: true, includeStaff: false, texts: { item: "" } }, ["last"]);
    expect(result).toEqual({ ok: false, errors: { name: { code: "taken" }, count: { code: "range" }, item: { code: "required" } } });
  });
  it("keeps the texts of each mode apart", () => {
    const input = { ...defaultCommandSettings("results"), texts: { message: "{team}: {list}" }, playerTexts: { message: "{channel}: {list}" } };
    expect(parseBuiltinCommand("results", input, [])).toEqual({ ok: true, value: input });
    expect(parseBuiltinCommand("results", { ...input, playerTexts: { item: "{oops}" } }, [])).toEqual({
      ok: false,
      errors: { "playerTexts.item": { code: "unknownVariable", variable: "oops" } },
    });
    // Texts stored before the "player" mode stay the ones of the "team" mode.
    expect(resolveCommands({ results: { texts: { message: "{list}" } } }).results).toMatchObject({ texts: { message: "{list}" }, playerTexts: {} });
  });
  it("accepts the defaults", () => {
    expect(parseBuiltinCommand("team", defaultCommandSettings("team"), []).ok).toBe(true);
    expect(resolveCommands({ team: { name: "roster" } }).team).toMatchObject({ name: "roster", enabled: true });
  });
});
