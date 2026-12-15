/**
 * GC-Stats - data-explorer actions
 *
 * Runs a query of the builder: access, validation, rate limit, execution.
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
import { validateQuery } from "./query";
import { runQuery } from "./run";
import type { ExplorerResult } from "./types";

const RATE_LIMITS = [
  { name: "minute", windowMs: 60_000, max: 10 },
  { name: "hour", windowMs: 60 * 60_000, max: 30 },
];

export async function runBuilderQuery(input: unknown): Promise<ExplorerResult> {
  const access = await getExplorerAccess();
  if (!access.ok) return { status: "error", code: access.reason };

  try {
    const schema = await getExplorerSchema();
    // Validated before the rate limit: fixing a form does not use up the allowance.
    const validated = validateQuery(input, schema);
    if (!validated.ok) return { status: "invalid", errors: validated.errors };

    for (const limit of RATE_LIMITS) {
      if (!(await checkRateLimit(`data-explorer:builder:${limit.name}:${access.userId}`, limit.windowMs, limit.max))) {
        return { status: "error", code: "rateLimited" };
      }
    }

    return { status: "ok", ...(await runQuery(validated.query, schema)) };
  } catch (error) {
    const requestId = await logExplorerError("builder", access.userId, input, error);
    return { status: "error", code: error instanceof CubeError && error.status === null ? "unavailable" : "failed", requestId };
  }
}
