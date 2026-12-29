/**
 * GC-Stats - handler
 *
 * Shared auth, rate limit and logging wrapper for every /api/v1 route,
 * mapping handler results and thrown ApiV1Error to the right HTTP status.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */
import { NextResponse, after } from "next/server";
import { db } from "@gc-stats/db/client";
import { apiRequestLog, GameFeatureUnavailableError } from "@gc-stats/db";
import { resolveApiKey, type ResolvedApiKey } from "./auth";
import { checkRateLimit, type RateLimitVerdict } from "./rate-limit";
import { getPublicApiConfig } from "@/lib/public-api/config";
import { hiddenGamePathGate } from "@/lib/api/game-gate";
import { logError } from "@/lib/monitoring/log-error";
/** Thrown by a query/route to short-circuit `withApiV1` with a specific status (400 bad params, ...). */
export class ApiV1Error extends Error {
  constructor(
    public status: number,
    message: string,
    /** Extra fields of the error body, such as the invalid fields of a query. */
    public details?: Record<string, unknown>,
    public headers?: Record<string, string>,
  ) {
    super(message);
  }
}
const RESPONSE_CACHE_TTL_MS = 60_000;
const RESPONSE_CACHE_MAX_ENTRIES = 500;
const responseCache = new Map<string, { expiresAt: number; value: Promise<unknown> }>();

/** Per instance GET cache, applied after auth and rate limit. Concurrent identical requests share one run; 404s and errors are never kept. */
function cachedResult<T>(request: Request, run: () => Promise<T | null>): Promise<T | null> {
  if (request.method !== "GET") return run();
  const key = request.url;
  const hit = responseCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value as Promise<T | null>;

  const value = run();
  responseCache.set(key, { expiresAt: Date.now() + RESPONSE_CACHE_TTL_MS, value });
  value.then(
    (result) => {
      if (result === null) responseCache.delete(key);
    },
    () => responseCache.delete(key),
  );
  if (responseCache.size > RESPONSE_CACHE_MAX_ENTRIES) {
    const oldest = responseCache.keys().next().value;
    if (oldest !== undefined) responseCache.delete(oldest);
  }
  return value;
}

function logRequest(request: Request, endpointTemplate: string, apiKeyId: number | null, startedAt: number, statusCode: number) {
  if (apiKeyId == null) return;
  const durationMs = Date.now() - startedAt;
  const userAgent = request.headers.get("user-agent");
  const method = request.method;
  // Fire-and-forget, same fail-open style as lib/notify.ts's email send —
  // a logging failure must never take down the actual API response.
  after(() =>
    db
      .insert(apiRequestLog)
      .values({ apiKeyId, method, endpoint: endpointTemplate, statusCode, durationMs, userAgent })
      .catch((err) => logError("Failed to log API v1 request", err)),
  );
}
/** 429 naming which limit was hit: the account's (all its keys together) or this key's own. */
function rateLimitedResponse({ scope, limit, windowSeconds, retryAfter }: Extract<RateLimitVerdict, { ok: false }>): NextResponse {
  const error =
    scope === "account" ? "Account rate limit exceeded, shared by all the API keys of this account" : "API key rate limit exceeded, set on this key only";
  return NextResponse.json(
    { error, scope, limit, windowSeconds },
    { status: 429, headers: { "Retry-After": String(retryAfter), "X-RateLimit-Scope": scope, "X-RateLimit-Limit": String(limit) } },
  );
}

/**
 * Auth (`x-api-key`) + rate limit + logging wrapper for every `/api/v1`
 * route. `endpointTemplate` is the route's path *shape* (e.g. "/v1/teams/:id"),
 * never the literal request path — `apiRequestLog.endpoint` is grouped by it
 * for the per-endpoint stats already built on /admin + /dashboard.
 *
 * A request for a game that is not public yet answers 404 (see hiddenGamePathGate).
 * `handler` returning `null` is treated as 404 (resource not found).
 * `cost` (default 1) is how much of the per-minute window this call consumes
 * — heavier endpoints (teams/players V2) charge more than 1.
 */
export async function withApiV1<T>(
  request: Request,
  endpointTemplate: string,
  handler: (key: ResolvedApiKey) => Promise<T | null>,
  cost = 1,
  // Off when the answer depends on who asks: the cache is shared by every key.
  { cache = true }: { cache?: boolean } = {},
): Promise<NextResponse> {
  // A game that is not public yet answers 404 before anything else, so the key check can't reveal it exists. Every
  // path segment is checked, not a fixed position: the route's [game] param is always one of them, so a moved route
  // or an extra prefix can't skip the gate.
  const hidden = hiddenGamePathGate(request);
  if (hidden) return hidden;
  const startedAt = Date.now();
  const key = await resolveApiKey(request);
  if (!key) {
    return NextResponse.json({ error: "Missing or invalid x-api-key header" }, { status: 401 });
  }
  if ("suspended" in key) {
    return NextResponse.json({ error: "This API key is suspended, contact us on Discord to request its reinstatement" }, { status: 403 });
  }
  const publicConfig = key.kind === "public" ? await getPublicApiConfig() : null;
  if (publicConfig && !publicConfig.enabled) {
    logRequest(request, endpointTemplate, key.id, startedAt, 403);
    return NextResponse.json({ error: "Public API keys are currently disabled" }, { status: 403 });
  }
  if (key.kind === "partner" && !key.account) {
    logRequest(request, endpointTemplate, key.id, startedAt, 403);
    return NextResponse.json({ error: "This account no longer has partner API access, contact us on Discord" }, { status: 403 });
  }
  const verdict = await checkRateLimit(key, publicConfig?.ratePerMinute ?? 0, cost);
  if (!verdict.ok) {
    logRequest(request, endpointTemplate, key.id, startedAt, 429);
    return rateLimitedResponse(verdict);
  }
  try {
    const result = cache ? await cachedResult(request, () => handler(key)) : await handler(key);
    if (result === null) {
      logRequest(request, endpointTemplate, key.id, startedAt, 404);
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    logRequest(request, endpointTemplate, key.id, startedAt, 200);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof GameFeatureUnavailableError) {
      logRequest(request, endpointTemplate, key.id, startedAt, 404);
      return NextResponse.json({ error: "Not available for this game" }, { status: 404 });
    }
    if (err instanceof ApiV1Error) {
      logRequest(request, endpointTemplate, key.id, startedAt, err.status);
      return NextResponse.json({ error: err.message, ...err.details }, { status: err.status, headers: err.headers });
    }
    logError("API v1 error on %s", endpointTemplate, err);
    logRequest(request, endpointTemplate, key.id, startedAt, 500);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
