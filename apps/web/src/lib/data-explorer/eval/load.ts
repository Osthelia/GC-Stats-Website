/**
 * GC-Stats - data-explorer load test
 *
 * Runs the heaviest queries the validation lets through, alone then together,
 * and reports their duration. Needs Cube running:
 * npx tsx --env-file=.env.local src/lib/data-explorer/eval/load.ts [parallel]
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getExplorerSchema, loadCubeRows } from "../cube";
import { buildCubeQuery, validateQuery } from "../query";
import { HIDDEN_DIMENSIONS, MAX_DIMENSIONS, MAX_LIMIT, MAX_MEASURES, type ExplorerView } from "../types";

const PARALLEL = Number(process.argv[2]) || 10;
/** The widest groupings first: they make the most rows. */
const DIMENSIONS = ["played_at", "player_handle", "team_name", "opponent_name", "tournament_name", "map_name", "agent_name", "patch", "stage_name"];

/** Every window of 366 days, so that no two queries share a cache entry. */
const period = (yearsAgo: number) => {
  const to = new Date(Date.now() - yearsAgo * 366 * 86_400_000);
  return [new Date(to.getTime() - 366 * 86_400_000), to].map((date) => date.toISOString().slice(0, 10));
};

function heaviest(view: ExplorerView, offset: number, yearsAgo: number) {
  const names = DIMENSIONS.filter((name) => !HIDDEN_DIMENSIONS.includes(name) && view.dimensions.some((d) => d.name === name));
  return {
    view: view.name,
    measures: view.measures.slice(offset, offset + MAX_MEASURES).map((m) => m.name),
    dimensions: [...names.slice(offset % names.length), ...names.slice(0, offset % names.length)].slice(0, MAX_DIMENSIONS),
    granularity: "day",
    filters: [{ member: "played_at", operator: "inDateRange", values: period(yearsAgo) }],
    order: [],
    limit: MAX_LIMIT - offset,
  };
}

async function main() {
  const schema = await getExplorerSchema();
  async function time(input: ReturnType<typeof heaviest>) {
    const validated = validateQuery(input, schema);
    if (!validated.ok) throw new Error(JSON.stringify(validated.errors));
    const started = Date.now();
    const rows = await loadCubeRows(buildCubeQuery(validated.query, schema).cubeQuery);
    return { ms: Date.now() - started, rows: rows.length };
  }

  for (const view of schema) console.log("alone %s %o", view.name, await time(heaviest(view, 0, 0)));

  const queries = Array.from({ length: PARALLEL }, (_, i) => heaviest(schema[i % schema.length]!, 1 + Math.floor(i / schema.length), i % 3));
  const started = Date.now();
  const results = await Promise.allSettled(queries.map(time));
  const times = results.flatMap((r) => (r.status === "fulfilled" ? [r.value.ms] : [])).sort((a, b) => a - b);
  console.log("together %o", {
    queries: PARALLEL,
    failed: results.length - times.length,
    medianMs: times[Math.floor(times.length / 2)],
    maxMs: times.at(-1),
    totalMs: Date.now() - started,
  });
  for (const result of results) if (result.status === "rejected") console.log("failure %s", (result.reason as Error).message);
}

void main();
