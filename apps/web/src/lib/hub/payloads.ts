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
import { PLAYER_TOPICS, TOPICS, X_HANDLE_RE, type Verdict } from "@/lib/roster-watch/constants";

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

const tweetSchema = z.object({
  id: z.string().regex(/^\d{1,20}$/),
  url,
  handle,
  text: text(30_000),
  text_en: text(30_000).nullable(),
  media: z.array(z.object({ kind: z.enum(["photo", "video"]), url, preview_url: url.nullable() })).max(16),
  posted_at_ms: z.number().int().positive().max(8_640_000_000_000_000),
});

/** What the Hub decided about one tweet, the topics are those of the rules of the account kind. */
const resultSchema = <const T extends readonly [string, ...string[]]>(topics: T) =>
  z.discriminatedUnion("stage", [
    z.object({ stage: z.literal("excluded"), rule_id: text(100) }),
    z.object({
      stage: z.literal("classified"),
      verdict: z.enum(["relevant", "not_relevant", "unsure"]),
      topic: z.enum(topics),
      players: z.array(text(100)).max(50),
      reason: text(2000),
      model: text(100),
      input_tokens: count,
      output_tokens: count,
    }),
    z.object({ stage: z.literal("error"), fault }),
  ]);

/** A tweet of a team. A Hub that does not send `kind` only follows teams. */
export const signalSchema = z.object({
  kind: z.literal("team").default("team"),
  tweet: tweetSchema,
  result: resultSchema(TOPICS),
});

/** A tweet of a player, read in waves. */
export const playerSignalSchema = z.object({
  kind: z.literal("player"),
  tweet: tweetSchema,
  result: resultSchema(PLAYER_TOPICS),
});

/** Any body of `x-signals`, told apart by `kind`. */
export const hubSignalSchema = z.union([playerSignalSchema, signalSchema]);

export type AccountStatusPayload = z.infer<typeof accountStatusSchema>;
export type SignalPayload = z.infer<typeof signalSchema>;
export type PlayerSignalPayload = z.infer<typeof playerSignalSchema>;

/** The columns the two kinds of signals have in common. */
type CommonPayload = {
  tweet: z.infer<typeof tweetSchema>;
  result: { stage: "excluded"; rule_id: string } | { stage: "classified" | "error" };
};

function commonColumns({ tweet, result }: CommonPayload) {
  return {
    tweetId: tweet.id,
    tweetUrl: tweet.url,
    text: tweet.text,
    textEn: tweet.text_en,
    media: tweet.media.map((m) => ({ type: m.kind, url: m.url, previewUrl: m.preview_url })),
    tweetedAt: new Date(tweet.posted_at_ms),
    stage: result.stage,
    exclusionRuleId: result.stage === "excluded" ? result.rule_id : null,
  };
}

const VERDICT_BY_HUB_VERDICT = { relevant: "roster", not_relevant: "not_roster", unsure: "unsure" } as const satisfies Record<string, Verdict>;

export function signalColumns(payload: SignalPayload) {
  const { result } = payload;
  return {
    ...commonColumns(payload),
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

/** The verdicts of the Hub are kept as they are for players. */
export function playerSignalColumns(payload: PlayerSignalPayload) {
  const { result } = payload;
  return {
    ...commonColumns(payload),
    xHandle: payload.tweet.handle.toLowerCase(),
    ...(result.stage === "classified"
      ? {
          verdict: result.verdict,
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
