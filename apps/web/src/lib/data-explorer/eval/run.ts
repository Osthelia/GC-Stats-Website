/**
 * GC-Stats - data-explorer eval eval run
 *
 * Asks every question to each model and reports accuracy, latency and tokens.
 * Costs real money. Needs Cube running:
 * npx tsx --env-file=.env.local src/lib/data-explorer/eval/run.ts <provider:model>...
 * Providers: infomaniak (platform key) and anthropic (CLAUDE_KEY).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { writeFileSync } from "node:fs";
import { getExplorerSchema } from "../cube";
import { normalizeModelQuery } from "../nl-normalize";
import { buildSystemPrompt } from "../nl-prompt";
import { callModel, ModelError, type ModelCredentials, type ModelProvider } from "../nl-providers";
import { validateQuery } from "../query";
import type { ExplorerQuery } from "../types";
import { EVAL_QUESTIONS, type Expected } from "./questions";

const CONCURRENCY = 1;
/** Infomaniak's first rate limit level is low: calls are spaced out, and a refused one is tried again. */
const PAUSE_MS = 1400;
const RETRY_PAUSE_MS = 20_000;
const MAX_ATTEMPTS = 6;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function callSpaced(...args: Parameters<typeof callModel>) {
  for (let attempt = 1; ; attempt++) {
    await sleep(PAUSE_MS);
    const started = Date.now();
    try {
      return { answer: await callModel(...args), ms: Date.now() - started };
    } catch (error) {
      if (!(error instanceof ModelError && error.status === 429) || attempt === MAX_ATTEMPTS) throw error;
      await sleep(RETRY_PAUSE_MS);
    }
  }
}

/** Empty when the query is what was expected. */
function mistakes(query: ExplorerQuery | null, expected: Expected): string[] {
  if ("answerable" in expected) return query ? ["should not answer"] : [];
  if (!query) return ["refused"];
  const found: string[] = [];
  if (![expected.view].flat().includes(query.view)) found.push(`view ${query.view}`);
  for (const group of expected.measures) if (!group.some((m) => query.measures.includes(m))) found.push(`no measure ${group[0]}`);
  for (const d of expected.dimensions ?? []) if (!query.dimensions.includes(d)) found.push(`no dimension ${d}`);
  for (const [member, text] of expected.filters ?? []) {
    // "_handle" stands for any handle: the field depends on the view.
    const matches = (name: string) => (member.startsWith("_") ? name.endsWith(member) : name === member);
    if (!query.filters.some((f) => matches(f.member) && f.values.some((v) => v.toLowerCase().includes(text.toLowerCase()))))
      found.push(`no filter ${member} ${text}`);
  }
  // A named player, team or tournament with no period asked covers all time.
  const members = (expected.filters ?? []).map(([member]) => member);
  const named = members.some((m) => /(_handle|^team_name|^opponent_name|^tournament_name)$/.test(m));
  if (named && !members.includes("played_at") && query.filters.some((f) => f.member === "played_at")) found.push("unwanted period");
  if (expected.order && query.order[0]?.direction !== expected.order) found.push("order");
  if (expected.limit && query.limit !== expected.limit) found.push("limit");
  return found;
}

function credentialsFor(provider: ModelProvider): ModelCredentials {
  const apiKey = { infomaniak: process.env.GCS_INFOMANIAK_API_KEY, anthropic: process.env.CLAUDE_KEY, openai: undefined, custom: undefined }[provider];
  if (!apiKey) throw new Error(`No key to evaluate the provider "${provider}"`);
  return { provider, apiKey, productId: process.env.GCS_INFOMANIAK_PRODUCT_ID };
}

async function main() {
  const schema = await getExplorerSchema();
  const system = buildSystemPrompt(schema, new Date().toISOString().slice(0, 10));
  const report: object[] = [];

  for (const target of process.argv.slice(2)) {
    const separator = target.indexOf(":");
    const provider = target.slice(0, separator) as ModelProvider;
    const model = target.slice(separator + 1);
    const credentials = credentialsFor(provider);

    const queue = [...EVAL_QUESTIONS];
    const results: { question: string; mistakes: string[]; ms: number; inputTokens: number; outputTokens: number; answer?: unknown }[] = [];
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        for (let item = queue.shift(); item; item = queue.shift()) {
          const started = Date.now();
          try {
            const { answer, ms } = await callSpaced(credentials, system, item.question, model);
            let query = normalizeModelQuery(answer.input, schema);
            let invalid: string[] = [];
            if (query) {
              const validated = validateQuery(query, schema);
              if (validated.ok) query = validated.query;
              else invalid = validated.errors.map((e) => `invalid ${e.field} ${e.code}`);
            }
            const found = [...invalid, ...mistakes(query, item.expected)];
            results.push({
              question: item.question,
              mistakes: found,
              ms,
              inputTokens: answer.inputTokens,
              outputTokens: answer.outputTokens,
              answer: found.length ? answer.input : undefined,
            });
          } catch (error) {
            results.push({
              question: item.question,
              mistakes: [`call: ${(error as Error).message.slice(0, 200)}`],
              ms: Date.now() - started,
              inputTokens: 0,
              outputTokens: 0,
            });
          }
        }
      }),
    );

    const times = results.map((r) => r.ms).sort((a, b) => a - b);
    const mean = (values: number[]) => Math.round(values.reduce((a, b) => a + b, 0) / values.length);
    const summary = {
      model,
      correct: `${results.filter((r) => r.mistakes.length === 0).length}/${results.length}`,
      medianMs: times[Math.floor(times.length / 2)],
      p90Ms: times[Math.floor(times.length * 0.9)],
      meanInputTokens: mean(results.map((r) => r.inputTokens)),
      meanOutputTokens: mean(results.map((r) => r.outputTokens)),
    };
    console.log("%o", summary);
    report.push({ ...summary, failures: results.filter((r) => r.mistakes.length > 0) });
  }
  writeFileSync(process.env.GCS_EVAL_REPORT || "data-explorer-eval.json", JSON.stringify(report, null, 2));
}

void main();
