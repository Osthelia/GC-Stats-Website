/**
 * GC-Stats - hub payloads test
 *
 * Validation and mapping of the signals of the Hub.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { hubSignalSchema, playerSignalColumns, signalColumns, signalSchema } from "./payloads";

const tweet = {
  id: "1541815603606036480",
  url: "https://x.com/team/status/1541815603606036480",
  handle: "team",
  text: "Welcome\0 Nyx",
  text_en: null,
  media: [{ kind: "video", url: "https://example.com/v.mp4", preview_url: null }],
  posted_at_ms: 1_656_432_460_105,
};
const classified = {
  stage: "classified",
  verdict: "relevant",
  topic: "roster_join",
  players: ["Nyx"],
  reason: "Joins.",
  model: "model",
  input_tokens: 1,
  output_tokens: 2,
};

describe("signalSchema", () => {
  it("maps a classified tweet to the stored verdicts", () => {
    const columns = signalColumns(signalSchema.parse({ tweet, result: classified }));
    expect(columns).toMatchObject({ verdict: "roster", stage: "classified", text: "Welcome Nyx", exclusionRuleId: null });
    expect(columns.media).toEqual([{ type: "video", url: "https://example.com/v.mp4", previewUrl: null }]);
  });

  it("keeps excluded and failed tweets without verdict", () => {
    const excluded = signalColumns(signalSchema.parse({ tweet, result: { stage: "excluded", rule_id: "hype" } }));
    expect(excluded).toMatchObject({ stage: "excluded", exclusionRuleId: "hype" });
    expect(excluded).not.toHaveProperty("verdict");
    const failed = signalSchema.parse({ tweet, result: { stage: "error", fault: { origin: "provider", code: "llm_timeout" } } });
    expect(signalColumns(failed)).not.toHaveProperty("verdict");
  });

  it("refuses unsafe URLs and unknown values", () => {
    for (const body of [
      { tweet: { ...tweet, url: "javascript:alert(1)" }, result: classified },
      { tweet: { ...tweet, handle: "a b" }, result: classified },
      { tweet, result: { ...classified, topic: "unknown" } },
      { tweet, result: { ...classified, verdict: "roster" } },
    ])
      expect(signalSchema.safeParse(body).success).toBe(false);
  });
});

describe("hubSignalSchema", () => {
  const lft = { ...classified, verdict: "relevant", topic: "lft" };

  it("takes a signal without kind for a team, as before the players", () => {
    const parsed = hubSignalSchema.parse({ tweet, result: classified });
    expect(parsed.kind).toBe("team");
  });

  it("keeps the verdicts of the Hub for a player", () => {
    const parsed = hubSignalSchema.parse({ kind: "player", tweet: { ...tweet, handle: "Ana_VAL" }, result: lft });
    expect(parsed.kind).toBe("player");
    if (parsed.kind !== "player") return;
    expect(playerSignalColumns(parsed)).toMatchObject({ verdict: "relevant", topic: "lft", xHandle: "ana_val", stage: "classified" });
  });

  it("does not mix the topics of teams and players", () => {
    expect(hubSignalSchema.safeParse({ kind: "player", tweet, result: { ...classified, topic: "roster_bench" } }).success).toBe(false);
    expect(hubSignalSchema.safeParse({ kind: "team", tweet, result: lft }).success).toBe(false);
    expect(hubSignalSchema.safeParse({ kind: "other", tweet, result: classified }).success).toBe(false);
  });
});

