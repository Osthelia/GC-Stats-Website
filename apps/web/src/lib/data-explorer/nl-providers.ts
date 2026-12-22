/**
 * GC-Stats - data-explorer nl-providers
 *
 * Calls to the model providers (Infomaniak, OpenAI, Anthropic, or any OpenAI
 * compatible endpoint): one forced tool call per question, and the check of a
 * user's own key. Server only.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { guardedFetch } from "./guarded-fetch";
import { TOOL_DESCRIPTION, TOOL_NAME, TOOL_SCHEMA } from "./nl-prompt";

export const MODEL_PROVIDERS = ["infomaniak", "anthropic", "openai", "custom"] as const;
export type ModelProvider = (typeof MODEL_PROVIDERS)[number];

/** The providers with a known address, a custom one carries its own model. */
type HostedProvider = Exclude<ModelProvider, "custom">;

const DEFAULT_MODELS: Record<HostedProvider, string> = {
  infomaniak: "google/gemma-4-31B-it",
  anthropic: "claude-haiku-5-5",
  openai: "gpt-6-luna",
};

const MODEL_ENV: Record<HostedProvider, string> = {
  infomaniak: "GCS_DATA_EXPLORER_INFOMANIAK_MODEL",
  anthropic: "GCS_DATA_EXPLORER_ANTHROPIC_MODEL",
  openai: "GCS_DATA_EXPLORER_OPENAI_MODEL",
};

export const modelFor = (provider: HostedProvider) => process.env[MODEL_ENV[provider]] || DEFAULT_MODELS[provider];

const CALL_TIMEOUT_MS = 20_000;
const KEY_CHECK_TIMEOUT_MS = 10_000;
const MAX_OUTPUT_TOKENS = 1500;

/** `productId` is only used by Infomaniak, whose address depends on the account, `baseUrl` and `model` by a custom endpoint. */
export type ModelCredentials = { provider: ModelProvider; apiKey: string; productId?: string; baseUrl?: string; model?: string };
export type ModelAnswer = { input: unknown; model: string; inputTokens: number; outputTokens: number };

export class ModelError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    /** False when the model never ran, so the question must not be counted. */
    readonly reached: boolean,
    /** The key has no money left, or its budget is reached. */
    readonly exhausted = false,
  ) {
    super(message);
  }
}

const infomaniakBase = (productId: string) => `https://api.infomaniak.com/2/ai/${encodeURIComponent(productId)}/openai/v1`;

// Each provider says it its own way, a plain rate limit is not one.
const EXHAUSTED = /insufficient_quota|billing_hard_limit|billing_error|credit balance is too low|specified API usage limits|spending limit/i;

const isExhausted = (status: number, body: string) => status === 402 || ([400, 403, 429].includes(status) && EXHAUSTED.test(body));

/** `guarded` for an address chosen by a user. */
async function post(url: string, headers: Record<string, string>, body: object, guarded = false): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    const request = { method: "POST" as const, headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(body) };
    const target = new URL(url).toString();
    response = guarded
      ? await guardedFetch(target, { ...request, timeoutMs: CALL_TIMEOUT_MS })
      : await fetch(target, { ...request, cache: "no-store", signal: AbortSignal.timeout(CALL_TIMEOUT_MS) });
  } catch (error) {
    // A timeout may still be billed, a refused connection is not.
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new ModelError(`Model request failed: ${error instanceof Error ? error.message : String(error)}`, null, timedOut);
  }
  const text = await response.text().catch(() => "");
  if (!response.ok)
    throw new ModelError(`Model responded ${response.status}: ${text.slice(0, 500)}`, response.status, false, isExhausted(response.status, text));
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new ModelError("Model response is not JSON", response.status, true);
  }
}

async function callAnthropic({ apiKey }: ModelCredentials, model: string, system: string, question: string): Promise<ModelAnswer> {
  const payload = (await post(
    "https://api.anthropic.com/v1/messages",
    { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    {
      model,
      max_tokens: MAX_OUTPUT_TOKENS,
      thinking: { type: "disabled" },
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      tools: [{ name: TOOL_NAME, description: TOOL_DESCRIPTION, input_schema: TOOL_SCHEMA }],
      tool_choice: { type: "tool", name: TOOL_NAME },
      messages: [{ role: "user", content: question }],
    },
  )) as { content?: { type: string; input?: unknown }[]; usage?: Record<string, number | undefined> };

  const block = payload.content?.find((b) => b.type === "tool_use");
  if (!block) throw new ModelError("Model returned no tool call", 200, true);
  const usage = payload.usage ?? {};
  return {
    input: block.input,
    model,
    inputTokens: (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0),
    outputTokens: usage.output_tokens ?? 0,
  };
}

/** Chat Completions, shared by OpenAI, Infomaniak and custom endpoints. */
async function callOpenAiCompatible(credentials: ModelCredentials, model: string, system: string, question: string): Promise<ModelAnswer> {
  const infomaniak = credentials.provider === "infomaniak";
  if (infomaniak && !credentials.productId) throw new ModelError("Infomaniak product id is missing", null, false);
  const custom = credentials.provider === "custom";
  if (custom && !credentials.baseUrl) throw new ModelError("Custom endpoint address is missing", null, false);
  const base = custom ? credentials.baseUrl! : infomaniak ? infomaniakBase(credentials.productId!) : "https://api.openai.com/v1";

  const payload = (await post(
    `${base}/chat/completions`,
    { authorization: `Bearer ${credentials.apiKey}` },
    {
      model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: question },
      ],
      tools: [{ type: "function", function: { name: TOOL_NAME, description: TOOL_DESCRIPTION, parameters: TOOL_SCHEMA } }],
      tool_choice: { type: "function", function: { name: TOOL_NAME } },
      // A custom endpoint gets the most widely understood parameters only.
      // OpenAI only takes tools on Chat Completions without reasoning.
      ...(custom
        ? { max_tokens: MAX_OUTPUT_TOKENS }
        : infomaniak
          ? { max_tokens: MAX_OUTPUT_TOKENS, temperature: 0 }
          : { max_completion_tokens: MAX_OUTPUT_TOKENS, reasoning_effort: "none" }),
    },
    custom,
  )) as {
    choices?: { message?: { tool_calls?: { function?: { arguments?: unknown } }[] } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  const args = payload.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
  // Some compatible servers send the arguments already decoded.
  const decoded = custom && typeof args === "object" && args !== null;
  if (typeof args !== "string" && !decoded) throw new ModelError("Model returned no tool call", 200, true);
  let input: unknown;
  try {
    input = typeof args === "string" ? JSON.parse(args) : args;
  } catch {
    throw new ModelError("Model tool call is not JSON", 200, true);
  }
  return { input, model, inputTokens: payload.usage?.prompt_tokens ?? 0, outputTokens: payload.usage?.completion_tokens ?? 0 };
}

const credentialsModel = (credentials: ModelCredentials) => (credentials.provider === "custom" ? (credentials.model ?? "") : modelFor(credentials.provider));

export function callModel(credentials: ModelCredentials, system: string, question: string, model = credentialsModel(credentials)): Promise<ModelAnswer> {
  const call = credentials.provider === "anthropic" ? callAnthropic : callOpenAiCompatible;
  return call(credentials, model, system, question);
}

export type KeyCheck = { ok: true; productId?: string } | { ok: false; reason: "rejected" | "noProduct" | "unreachable" };

export type ModelList = { ok: true; models: string[] } | { ok: false; reason: "rejected" | "unreachable" | "urlPrivate" };

const isPrivateRefusal = (error: unknown) => error instanceof Error && error.message.includes("private address");

/** The models a custom endpoint says it serves. Costs nothing. */
export async function listEndpointModels(baseUrl: string, apiKey: string): Promise<ModelList> {
  try {
    const response = await guardedFetch(`${baseUrl}/models`, {
      method: "GET",
      headers: { authorization: `Bearer ${apiKey}` },
      timeoutMs: KEY_CHECK_TIMEOUT_MS,
    });
    if (response.status === 401 || response.status === 403) return { ok: false, reason: "rejected" };
    if (!response.ok) return { ok: false, reason: "unreachable" };
    const payload = (await response.json()) as { data?: { id?: unknown }[] };
    const models = (payload.data ?? []).flatMap((model) => (typeof model?.id === "string" ? [model.id] : []));
    return { ok: true, models: models.sort() };
  } catch (error) {
    return { ok: false, reason: isPrivateRefusal(error) ? "urlPrivate" : "unreachable" };
  }
}

export type EndpointCheck = { ok: true } | { ok: false; reason: "rejected" | "unreachable" | "urlPrivate" | "modelRefused" };

/**
 * One real tool call: "OpenAI compatible" does not guarantee a forced tool call.
 * The model list is not required, some servers have none. Costs a few tokens.
 */
export async function checkEndpoint(credentials: ModelCredentials): Promise<EndpointCheck> {
  try {
    await callModel(credentials, "This is a connection test. Call the tool.", "Total kills of all players.");
    return { ok: true };
  } catch (error) {
    if (!(error instanceof ModelError)) return { ok: false, reason: "unreachable" };
    if (error.status === 401 || error.status === 403) return { ok: false, reason: "rejected" };
    if (error.status === null) return { ok: false, reason: isPrivateRefusal(error) ? "urlPrivate" : "unreachable" };
    return { ok: false, reason: "modelRefused" };
  }
}

/** Lists models (Infomaniak: AI products) with the key. Costs nothing. */
export async function checkModelKey(provider: HostedProvider, apiKey: string): Promise<KeyCheck> {
  const url = { infomaniak: "https://api.infomaniak.com/1/ai", anthropic: "https://api.anthropic.com/v1/models", openai: "https://api.openai.com/v1/models" }[
    provider
  ];
  const headers: Record<string, string> =
    provider === "anthropic" ? { "x-api-key": apiKey, "anthropic-version": "2023-06-01" } : { authorization: `Bearer ${apiKey}` };
  try {
    const response = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(KEY_CHECK_TIMEOUT_MS) });
    if (response.status === 401 || response.status === 403) return { ok: false, reason: "rejected" };
    if (!response.ok) return { ok: false, reason: "unreachable" };
    if (provider !== "infomaniak") return { ok: true };
    const payload = (await response.json()) as { data?: { product_id?: number }[] };
    const productId = payload.data?.[0]?.product_id;
    return productId ? { ok: true, productId: String(productId) } : { ok: false, reason: "noProduct" };
  } catch {
    return { ok: false, reason: "unreachable" };
  }
}
