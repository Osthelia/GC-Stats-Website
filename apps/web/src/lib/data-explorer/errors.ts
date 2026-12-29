/**
 * GC-Stats - data-explorer errors
 *
 * Writes the full detail of a failure to the error log and returns the
 * reference shown to the user. Server only.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { randomUUID } from "node:crypto";
import { db } from "@gc-stats/db/client";
import { dataExplorerErrorLogs } from "@gc-stats/db";
import { CubeError } from "./cube";
import { logError } from "@/lib/monitoring/log-error";

export async function logExplorerError(source: string, userId: string | null, payload: unknown, error: unknown): Promise<string> {
  const requestId = randomUUID();
  try {
    await db.insert(dataExplorerErrorLogs).values({
      requestId,
      userId,
      source,
      requestPayload: payload ?? null,
      errorCode: error instanceof CubeError ? "cube" : "internal",
      errorMessage: (error instanceof Error ? error.message : String(error)).slice(0, 4000),
      httpStatus: error instanceof CubeError ? error.status : null,
    });
  } catch (writeError) {
    logError("[data-explorer] could not log error %s: %o", requestId, writeError);
  }
  logError("[data-explorer] %s failed, reference %s: %o", source, requestId, error);
  return requestId;
}
