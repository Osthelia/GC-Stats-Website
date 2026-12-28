/**
 * GC-Stats - data-explorer actions
 *
 * Runs a query of the builder.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { getExplorerAccess } from "./access";
import { executeQuery } from "./execute";
import type { ExplorerResult } from "./types";

export async function runBuilderQuery(input: unknown): Promise<ExplorerResult> {
  const access = await getExplorerAccess();
  if (!access.ok) return { status: "error", code: access.reason };
  return executeQuery("builder", access, input);
}
