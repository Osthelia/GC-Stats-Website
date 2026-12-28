/**
 * GC-Stats - data-explorer execute
 *
 * Validation, limits and execution of a structured query, for the builder and
 * the API. The caller has already checked the access. Server only.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { CubeError, getExplorerSchema } from "./cube";
import type { ExplorerTier } from "./config-shared";
import { logExplorerError } from "./errors";
import { withExplorerRun, type RunKind } from "./guard";
import { validateQuery } from "./query";
import { runQuery } from "./run";
import type { ExplorerResult } from "./types";

export async function executeQuery(
  kind: Exclude<RunKind, "question">,
  access: { userId: string | null; tier: ExplorerTier; client?: string },
  input: unknown,
): Promise<ExplorerResult> {
  // Only the validated query is logged, never what the caller sent.
  let logged: unknown = null;
  const fail = async (error: unknown): Promise<ExplorerResult> => {
    const requestId = await logExplorerError(kind, access.userId, logged, error);
    return { status: "error", code: error instanceof CubeError && error.status === null ? "unavailable" : "failed", requestId };
  };

  try {
    const schema = await getExplorerSchema();
    // Validated before the limits: fixing a query does not use up the allowance.
    const validated = validateQuery(input, schema);
    if (!validated.ok) return { status: "invalid", errors: validated.errors };
    logged = validated.query;

    return await withExplorerRun<ExplorerResult>(kind, access, async (tracker) => {
      try {
        const data = await tracker.query(() => runQuery(validated.query, schema));
        return data ? { status: "ok", ...data } : { status: "error", code: "overloaded" };
      } catch (error) {
        return fail(error);
      }
    });
  } catch (error) {
    return fail(error);
  }
}
