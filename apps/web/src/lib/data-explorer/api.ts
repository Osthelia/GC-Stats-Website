/**
 * GC-Stats - data-explorer api
 *
 * HTTP side of the Data Explorer API: access of the key and status of each
 * failure. Server only.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { ResolvedApiKey } from "@/lib/api/v1/auth";
import { API_KEY_SCOPES, type ApiKeyScope } from "@/lib/api-key-scopes";
import { ApiV1Error } from "@/lib/api/v1/handler";
import { getPublicApiConfig } from "@/lib/public-api/config";
import { getExplorerKeyAccess } from "./access";
import { getExplorerConfig } from "./config";
import { quotaTier } from "./config-shared";
import { getExplorerSchema } from "./cube";
import { logExplorerError } from "./errors";
import { executeQuery } from "./execute";
import { getRunUsage } from "./guard";
import { isModelProvider, listKeys, type OwnKey } from "./keys";
import { answerQuestion } from "./question";
import { getQuotaStatus } from "./quota";
import type { ExplorerData, ExplorerFailure, ExplorerSchema, QuestionFailure } from "./types";

const DENIALS: Partial<Record<ExplorerFailure, string>> = {
  signedOut: "The Data Explorer needs a key linked to an account",
  notEnabled: "The Data Explorer is not enabled for the owner of this API key",
  sanctioned: "The owner of this API key is suspended or banned",
  closed: "The Data Explorer is currently closed",
};

const FAILURES: Partial<Record<ExplorerFailure, [number, string]>> = {
  concurrent: [429, "Another Data Explorer query is already running for this account"],
  rateLimited: [429, "Data Explorer request limit reached"],
  durationLimited: [429, "Data Explorer query time limit reached for this hour"],
  overloaded: [503, "The site is under load, try again later"],
  unavailable: [503, "The Data Explorer is unavailable, try again later"],
};

/** Far above the largest useful query or question. */
const MAX_BODY_BYTES = 64 * 1024;

/** The JSON body, read no further than the limit. `undefined` when it is not JSON. */
async function readBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return undefined;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new ApiV1Error(413, "The body is too large", { code: "bodyTooLarge", maxBytes: MAX_BODY_BYTES });
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return undefined;
  }
}

const retryHeaders = (retryAfter?: number): Record<string, string> | undefined => (retryAfter ? { "Retry-After": String(retryAfter) } : undefined);

const hasScope = (key: ResolvedApiKey, scope: ApiKeyScope) => key.scopes.includes(scope);

function missingScope(scope: ApiKeyScope | null) {
  const message = scope ? `This API key lacks the ${scope} scope` : "This API key has no Data Explorer scope";
  return new ApiV1Error(403, message, { code: "missingScope", ...(scope ? { scope } : {}) });
}

function requireScope(key: ResolvedApiKey, scope: ApiKeyScope) {
  if (!hasScope(key, scope)) throw missingScope(scope);
}

async function accessOf(key: ResolvedApiKey) {
  const access = await getExplorerKeyAccess(key);
  if (!access.ok) throw new ApiV1Error(403, DENIALS[access.reason]!, { code: access.reason });
  return access;
}

const QUESTION_FAILURES: Partial<Record<QuestionFailure, [number, string]>> = {
  quota: [429, "No included question left this month"],
  orgQuota: [429, "No question of this organization left"],
  keyExhausted: [429, "The model key has no credit left"],
  orgKeyExhausted: [429, "The organization's model key has no credit left"],
  payer: [403, "You cannot charge questions to this organization"],
  keyUnavailable: [400, "No such model key is available for this payer"],
  keyRejected: [400, "The provider refused the model key"],
  orgKeyRejected: [400, "The provider refused the organization's model key"],
  unanswerable: [422, "The Data Explorer cannot answer this question, try rephrasing it"],
  unknownName: [422, "A player, team or tournament of the question was not found"],
  model: [502, "The model gave no usable answer"],
  busy: [503, "The model is busy, try again later"],
  platformBudget: [503, "The included questions are not available for the rest of the month"],
};

const isPayer = (value: unknown) => value === "personal" || (Number.isSafeInteger(value) && (value as number) > 0);

export async function apiAsk(key: ResolvedApiKey, request: Request) {
  // Questions are counted per person, a key of an organization has no account to charge.
  if (!key.userId) throw new ApiV1Error(403, "Questions need the API key of a user account", { code: "signedOut" });
  requireScope(key, "data-explorer:ask");
  const access = await accessOf(key);
  const body = await readBody(request);
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new ApiV1Error(400, "The body must be a JSON object");
  const { question, payer = "personal", key: modelKey = "included" } = body as Record<string, unknown>;
  const errors = [
    ...(isPayer(payer) ? [] : [{ field: "payer", code: "invalid" }]),
    ...(modelKey === "included" || isModelProvider(modelKey) ? [] : [{ field: "key", code: "invalid" }]),
  ];
  if (errors.length > 0) throw new ApiV1Error(400, "Invalid request", { errors });
  if (payer !== "personal") requireScope(key, "data-explorer:organizations");

  const result = await answerQuestion(access, question, payer, modelKey);
  if (result.status === "ok") {
    const { interpretation, source, query, columns, rows, truncated, granularity } = result;
    return { interpretation, source, query, columns, rows, truncated, granularity };
  }
  if (result.status === "invalid") throw new ApiV1Error(400, "Invalid request", { errors: [{ field: "question", code: result.error }] });
  const code = result.code;
  const [status, message] = QUESTION_FAILURES[code] ??
    FAILURES[code as ExplorerFailure] ?? [DENIALS[code as ExplorerFailure] ? 403 : 500, DENIALS[code as ExplorerFailure] ?? "Internal server error"];
  throw new ApiV1Error(status, message, { code, requestId: result.requestId, name: result.name }, retryHeaders(result.retryAfter));
}

/**
 * The account behind the key: access, limits and what is left of them, questions and model keys. Never a secret.
 * Questions and model keys need the ask scope, organizations their own.
 */
export async function apiStatus(key: ResolvedApiKey) {
  if (!API_KEY_SCOPES.some((scope) => hasScope(key, scope))) throw missingScope(null);
  const asks = hasScope(key, "data-explorer:ask");
  const access = await getExplorerKeyAccess(key);
  const config = await getExplorerConfig();
  const included = access.ok ? quotaTier(access.tier) : null;
  const client = key.userId ?? (access.ok ? access.client : undefined);
  const [usage, quota, keys] = await Promise.all([
    client ? getRunUsage(client) : null,
    asks && key.userId && included ? getQuotaStatus(key.userId, config.quotas[included]) : null,
    asks && key.userId ? listKeys({ userId: key.userId }) : [],
  ]);
  const publicKey = ({ provider, active, status, linkedAt }: OwnKey) => ({ provider, preferred: active, status, linkedAt });

  const limits = access.ok ? config.limits[access.tier] : null;
  // Public keys carry no limit of their own: the configured one is shared by the keys of the account.
  const accountRateLimit = key.kind === "public" ? (await getPublicApiConfig()).ratePerMinute : (key.account?.rateLimit ?? null);
  const organizations = hasScope(key, "data-explorer:organizations") ? (quota?.organizations ?? []) : [];

  return {
    apiKey: {
      name: key.clientName,
      kind: key.kind,
      scopes: key.scopes,
      rateLimitPerMinute: key.rateLimit,
      accountRateLimitPerMinute: accountRateLimit,
    },
    access: access.ok ? { enabled: true, tier: access.tier, reason: null } : { enabled: false, tier: null, reason: access.reason },
    limits,
    // The counters also count refused calls, never report more than the limit.
    usage:
      usage && limits
        ? {
            lastMinute: Math.min(usage.lastMinute, limits.perMinute),
            lastHour: Math.min(usage.lastHour, limits.perHour),
            querySecondsLastHour: usage.querySecondsLastHour,
          }
        : usage,
    questions: quota
      ? {
          included: quota.share,
          includedUsed: quota.used,
          includedRemaining: Math.max(quota.share - quota.used, 0),
          ownKeyUsed: quota.personalUsed,
          includedUnavailable: quota.budgetSpent,
        }
      : null,
    modelKeys: keys.map(publicKey),
    organizations: organizations.map((org) => ({
      id: org.organizationId,
      name: org.name,
      includedRemaining: org.platformRemaining,
      ownKeyRemaining: org.keyRemaining,
      modelKeys: org.keys.map(publicKey),
    })),
  };
}

export async function apiSchema(key: ResolvedApiKey): Promise<{ views: ExplorerSchema }> {
  requireScope(key, "data-explorer:query");
  const access = await accessOf(key);
  try {
    return { views: await getExplorerSchema() };
  } catch (error) {
    const requestId = await logExplorerError("schema", access.userId, null, error);
    throw new ApiV1Error(503, FAILURES.unavailable![1], { code: "unavailable", requestId });
  }
}

export async function apiQuery(key: ResolvedApiKey, request: Request): Promise<Omit<ExplorerData, "query">> {
  requireScope(key, "data-explorer:query");
  const access = await accessOf(key);
  const input = await readBody(request);
  if (input === undefined) throw new ApiV1Error(400, "The body must be a JSON object");
  const result = await executeQuery("api", access, input);
  if (result.status === "ok") return { columns: result.columns, rows: result.rows, truncated: result.truncated, granularity: result.granularity };
  if (result.status === "invalid") throw new ApiV1Error(400, "Invalid query", { errors: result.errors });
  const [status, message] = FAILURES[result.code] ?? [500, "Internal server error"];
  throw new ApiV1Error(status, message, { code: result.code, requestId: result.requestId }, retryHeaders(result.retryAfter));
}
