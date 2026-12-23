/**
 * GC-Stats - data-explorer nl-normalize
 *
 * Repairs the usual slips of a model before the query goes through the same
 * validation as a query of the builder. Pure.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import {
  COMPANION_IDS,
  DEFAULT_LIMIT,
  ENTITY_FILTERS,
  GRANULARITIES,
  HIDDEN_DIMENSIONS,
  MAX_LIMIT,
  MAX_ORDER,
  SUB_FIELDS,
  UNSCOPED_VIEWS,
  type ExplorerFilter,
  type ExplorerQuery,
  type ExplorerSchema,
} from "./types";

export const DEFAULT_PERIOD_DAYS = 90;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
/** "player_stats.total_kills" and "total_kills" are the same member. Some models also copy the type mark of the prompt ("best_of#"). */
const bare = (value: unknown) => (typeof value === "string" ? value.slice(value.lastIndexOf(".") + 1).replace(/[#?@]+$/, "") : "");

/** Null when the model said it cannot answer, or returned nothing usable. */
export function normalizeModelQuery(input: unknown, schema: ExplorerSchema, now: Date = new Date()): ExplorerQuery | null {
  if (!isRecord(input) || input.answerable === false) return null;
  const view = schema.find((v) => v.name === input.view);
  if (!view) return null;

  const isMeasure = (name: string) => view.measures.some((m) => m.name === name);
  const isDimension = (name: string) => view.dimensions.some((d) => d.name === name);

  // A measure listed as a dimension, or the reverse, goes back to its own list. Unknown names stay for the validator to reject.
  const named = [
    ...list(input.measures).map((name) => ({ name: bare(name), asked: "measure" })),
    ...list(input.dimensions).map((name) => ({ name: bare(name), asked: "dimension" })),
  ].filter(({ name }) => name && !HIDDEN_DIMENSIONS.includes(name));
  const measures = [...new Set(named.filter(({ name, asked }) => isMeasure(name) || (!isDimension(name) && asked === "measure")).map((m) => m.name))];
  const dimensions = [...new Set(named.filter(({ name, asked }) => isDimension(name) || (!isMeasure(name) && asked === "dimension")).map((m) => m.name))];

  const filters: ExplorerFilter[] = list(input.filters)
    .filter(isRecord)
    .map((filter) => {
      const operator = typeof filter.operator === "string" ? filter.operator : "";
      const values = list(filter.values).map((value) => String(value));
      // "set" (has a value) with a list of values is read by some models as "is one of".
      return { member: bare(filter.member), operator: operator === "set" && values.some(Boolean) ? "equals" : operator, values };
    });

  const namesEntity = filters.some((f) => f.operator === "equals" && (f.member in ENTITY_FILTERS || (f.member in COMPANION_IDS && f.member !== "stage_name")));
  if (!UNSCOPED_VIEWS.includes(view.name) && !namesEntity && !filters.some((f) => f.operator === "inDateRange")) {
    const from = new Date(now.getTime() - DEFAULT_PERIOD_DAYS * 86_400_000);
    filters.push({ member: "played_at", operator: "inDateRange", values: [from.toISOString().slice(0, 10), now.toISOString().slice(0, 10)] });
  }

  // A round rate is never shown without the number of rounds behind it.
  if (measures.includes("round_win_rate") && isMeasure("rounds") && !measures.includes("rounds")) measures.push("rounds");

  // One sort or a list, the first ones matter most.
  const sorts = (Array.isArray(input.order) ? input.order : [input.order]).filter(isRecord);

  // A step (month, week) with a sort by date is a grouping by date the model forgot to list.
  const hasStep = (GRANULARITIES as readonly unknown[]).includes(input.granularity);
  if (hasStep && isDimension("played_at") && !dimensions.includes("played_at") && sorts.some((raw) => bare(raw.member) === "played_at"))
    dimensions.push("played_at");

  const order: ExplorerQuery["order"] = [];
  for (const raw of sorts) {
    const member = bare(raw.member);
    if (isMeasure(member) && !measures.includes(member)) measures.push(member);
    const sortable = measures.includes(member) || dimensions.includes(member) || dimensions.some((d) => SUB_FIELDS[d]?.includes(member));
    if (sortable && !order.some((o) => o.member === member) && order.length < MAX_ORDER)
      order.push({ member, direction: raw.direction === "asc" ? "asc" : "desc" });
  }
  const sortBy = measures[0] ?? dimensions[0];
  if (order.length === 0 && sortBy) order.push({ member: sortBy, direction: "desc" });

  const limit = typeof input.limit === "number" && Number.isInteger(input.limit) && input.limit > 0 ? Math.min(input.limit, MAX_LIMIT) : DEFAULT_LIMIT;
  const granularity = (GRANULARITIES as readonly unknown[]).includes(input.granularity) ? (input.granularity as string) : "month";

  return {
    view: view.name,
    measures,
    dimensions,
    granularity,
    filters,
    order,
    limit,
  };
}
