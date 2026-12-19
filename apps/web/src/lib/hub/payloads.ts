/**
 * GC-Stats - hub payloads
 *
 * Bodies sent by Osthelia Hub for the roster watch, and their mapping to the
 * columns of the signals. The contract is in docs/api.md of the Hub.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { z } from "zod";
import { TOPICS, X_HANDLE_RE, type Verdict } from "@/lib/roster-watch/constants";

/** PostgreSQL refuses NUL characters, a long value is cut rather than losing the tweet. */
const text = (max: number) => z.string().transform((value) => value.replaceAll("\0", "").slice(0, max));
const url = z.url({ protocol: /^https?$/ }).max(2048);
const handle = z.string().regex(X_HANDLE_RE);
const count = z.number().int().nonnegative().max(2_147_483_647);

const fault = z.object({ origin: z.enum(["hub", "provider", "account"]), code: z.string().regex(/^[a-z0-9_]{1,64}$/) });

export const accountStatusSchema = z.object({
  accounts: z
    .array(
      z.object({
        handle,
        user_id: z
          .string()
          .regex(/^\d{1,20}$/)
          .nullable(),
        fault: fault.nullable(),
      }),
    )
    .max(5000),
});

export const signalSchema = z.object({
  tweet: z.object({
    id: z.string().regex(/^\d{1,20}$/),
    url,
    handle,
    text: text(30_000),
    text_en: text(30_000).nullable(),
    media: z.array(z.object({ kind: z.enum(["photo", "video"]), url, preview_url: url.nullable() })).max(16),
    posted_at_ms: z.number().int().positive().max(8_640_000_000_000_000),
  }),
  result: z.discriminatedUnion("stage", [
    z.object({ stage: z.literal("excluded"), rule_id: text(100) }),
    z.object({
      stage: z.literal("classified"),
      verdict: z.enum(["relevant", "not_relevant", "unsure"]),
      topic: z.enum(TOPICS),
      players: z.array(text(100)).max(50),
      reason: text(2000),
      model: text(100),
      input_tokens: count,
      output_tokens: count,
    }),
    z.object({ stage: z.literal("error"), fault }),
  ]),
});

export type AccountStatusPayload = z.infer<typeof accountStatusSchema>;
export type SignalPayload = z.infer<typeof signalSchema>;

const VERDICT_BY_HUB_VERDICT = { relevant: "roster", not_relevant: "not_roster", unsure: "unsure" } as const satisfies Record<string, Verdict>;

export function signalColumns({ tweet, result }: SignalPayload) {
  return {
    tweetId: tweet.id,
    tweetUrl: tweet.url,
    text: tweet.text,
    textEn: tweet.text_en,
    media: tweet.media.map((m) => ({ type: m.kind, url: m.url, previewUrl: m.preview_url })),
    tweetedAt: new Date(tweet.posted_at_ms),
    stage: result.stage,
    exclusionRuleId: result.stage === "excluded" ? result.rule_id : null,
    ...(result.stage === "classified"
      ? {
          verdict: VERDICT_BY_HUB_VERDICT[result.verdict],
          topic: result.topic,
          players: result.players,
          llmReason: result.reason,
          llmModel: result.model,
          llmInputTokens: result.input_tokens,
          llmOutputTokens: result.output_tokens,
        }
      : {}),
  };
}
