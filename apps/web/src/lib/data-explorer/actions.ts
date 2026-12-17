/**
 * GC-Stats - data-explorer actions
 *
 * Runs a query of the builder: access, validation, limits, execution.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { getExplorerAccess } from "./access";
import { CubeError, getExplorerSchema } from "./cube";
import { logExplorerError } from "./errors";
import { withExplorerRun } from "./guard";
import { validateQuery } from "./query";
import { runQuery } from "./run";
import type { ExplorerResult } from "./types";

export async function runBuilderQuery(input: unknown): Promise<ExplorerResult> {
  const access = await getExplorerAccess();
  if (!access.ok) return { status: "error", code: access.reason };

  const fail = async (error: unknown): Promise<ExplorerResult> => {
    const requestId = await logExplorerError("builder", access.userId, input, error);
    return { status: "error", code: error instanceof CubeError && error.status === null ? "unavailable" : "failed", requestId };
  };

  try {
    const schema = await getExplorerSchema();
    // Validated before the limits: fixing a form does not use up the allowance.
    const validated = validateQuery(input, schema);
    if (!validated.ok) return { status: "invalid", errors: validated.errors };

    return await withExplorerRun<ExplorerResult>("builder", access, async (tracker) => {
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
