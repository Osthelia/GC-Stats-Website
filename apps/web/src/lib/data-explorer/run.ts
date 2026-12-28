/**
 * GC-Stats - data-explorer run
 *
 * Executes a validated query, for the builder and for questions. Server only.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { loadCubeRows } from "./cube";
import { buildCubeQuery } from "./query";
import type { ExplorerData, ExplorerQuery, ExplorerSchema, Granularity } from "./types";

export async function runQuery(query: ExplorerQuery, schema: ExplorerSchema): Promise<ExplorerData> {
  const { cubeQuery, columns } = buildCubeQuery(query, schema);
  const rows = await loadCubeRows(cubeQuery);
  return {
    query,
    columns,
    rows,
    truncated: rows.length >= query.limit,
    granularity: cubeQuery.timeDimensions.length ? (query.granularity as Granularity) : null,
  };
}
