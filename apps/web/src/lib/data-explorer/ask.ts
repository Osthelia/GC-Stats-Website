/**
 * GC-Stats - data-explorer ask
 *
 * Answers a question in plain language: access, rate limit, quota, model,
 * then the same validation and execution as the builder.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { checkRateLimit } from "@/lib/rate-limit";
import { getExplorerAccess } from "./access";
import { CubeError, getExplorerSchema } from "./cube";
import { logExplorerError } from "./errors";
import { isModelProvider, setKeyStatus, type KeyStatus } from "./keys";
import { resolveNames } from "./nl-entities";
import { normalizeModelQuery } from "./nl-normalize";
import { buildSystemPrompt } from "./nl-prompt";
import { callModel, ModelError, type ModelAnswer } from "./nl-providers";
import { validateQuery } from "./query";
import { claimQuestion, refundQuestion } from "./quota";
import { runQuery } from "./run";
import { MAX_QUESTION_LENGTH, type ExplorerKeyChoice, type ExplorerPayer, type ExplorerViewName, type QuestionResult } from "./types";

const RATE_LIMITS = [
  { name: "minute", windowMs: 60_000, max: 8 },
  { name: "hour", windowMs: 60 * 60_000, max: 15 },
];

export async function askQuestion(input: unknown, payer: unknown, key: unknown): Promise<QuestionResult> {
  const access = await getExplorerAccess();
  if (!access.ok) return { status: "error", code: access.reason };

  const question = typeof input === "string" ? input.trim() : "";
  if (!question) return { status: "invalid", error: "required" };
  if (question.length > MAX_QUESTION_LENGTH) return { status: "invalid", error: "tooLong" };
  if (payer !== "personal" && !Number.isSafeInteger(payer)) return { status: "error", code: "payer" };
  const chargedTo = payer as ExplorerPayer;
  if (key !== "included" && !isModelProvider(key)) return { status: "error", code: "keyUnavailable" };
  const choice: ExplorerKeyChoice = key;

  const fail = async (error: unknown, payload: object = {}) => logExplorerError("question", access.userId, { question, ...payload }, error);

  try {
    for (const limit of RATE_LIMITS) {
      if (!(await checkRateLimit(`data-explorer:question:${limit.name}:${access.userId}`, limit.windowMs, limit.max))) {
        return { status: "error", code: "rateLimited" };
      }
    }
    // Read before the quota: nothing is counted when the data cannot be queried.
    const schema = await getExplorerSchema();
    const claim = await claimQuestion(access.userId, chargedTo, choice);
    if (claim === "forbidden") return { status: "error", code: "payer" };
    if (claim === "keyUnavailable") return { status: "error", code: "keyUnavailable" };
    if (claim === "budget") return { status: "error", code: "platformBudget" };
    if (!claim) return { status: "error", code: chargedTo === "personal" ? "quota" : "orgQuota" };

    // Remembered on the key so that its owner sees it, never at the cost of the question.
    const remember = async (status: KeyStatus) => {
      if (claim.source === "platform") return;
      const owner = claim.organization ? { organizationId: claim.organization.id } : { userId: access.userId };
      await setKeyStatus(owner, claim.credentials.provider, status).catch((error) => console.warn("[data-explorer] key status not saved: %o", error));
    };

    let answer: ModelAnswer;
    try {
      answer = await callModel(claim.credentials, buildSystemPrompt(schema, new Date().toISOString().slice(0, 10)), question);
      await remember("ok");
    } catch (error) {
      if (!(error instanceof ModelError)) {
        // Anything else (prompt building, network failure) means no answer was given: the question is given back.
        await refundQuestion(access.userId, claim).catch((refundError) => console.warn("[data-explorer] refund failed: %o", refundError));
        throw error;
      }
      if (!error.reached) await refundQuestion(access.userId, claim);
      const requestId = await fail(error, { provider: claim.credentials.provider });
      if (claim.source === "platform") {
        return { status: "error", code: error.exhausted ? "platformBudget" : error.status === 429 ? "busy" : "model", requestId };
      }
      const organization = claim.source === "organization";
      if (error.exhausted) {
        await remember("exhausted");
        return { status: "error", code: organization ? "orgKeyExhausted" : "keyExhausted", requestId };
      }
      if (error.status === 401 || error.status === 403) {
        await remember("rejected");
        return { status: "error", code: organization ? "orgKeyRejected" : "keyRejected", requestId };
      }
      return { status: "error", code: error.status === 429 ? "busy" : "model", requestId };
    }

    const proposed = normalizeModelQuery(answer.input, schema);
    if (!proposed) return { status: "error", code: "unanswerable" };
    const resolved = await resolveNames(proposed.filters);
    if (!resolved.ok) return { status: "error", code: "unknownName", name: resolved.name };

    const validated = validateQuery({ ...proposed, filters: resolved.filters }, schema);
    if (!validated.ok) {
      const requestId = await fail(new Error(`Invalid model query: ${JSON.stringify(validated.errors)}`), { answer: answer.input });
      return { status: "error", code: "unanswerable", requestId };
    }

    const data = await runQuery(validated.query, schema);
    return {
      status: "ok",
      ...data,
      source: claim.source,
      interpretation: {
        view: validated.query.view as ExplorerViewName,
        filters: validated.query.filters.map((filter, index) => ({ ...filter, values: resolved.names[index] ?? filter.values })),
      },
    };
  } catch (error) {
    const requestId = await fail(error);
    return { status: "error", code: error instanceof CubeError && error.status === null ? "unavailable" : "failed", requestId };
  }
}
