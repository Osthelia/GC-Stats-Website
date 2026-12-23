/**
 * GC-Stats - data-explorer query
 *
 * Validates an untrusted explorer query against the Cube schema and turns it
 * into a Cube query. Pure, shared by the builder and, later, by the natural
 * language entry point.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import {
  COMPANION_IDS,
  ENTITY_FILTERS,
  FILTER_OPERATORS,
  GRANULARITIES,
  HIDDEN_DIMENSIONS,
  MAX_DATE_RANGE_DAYS,
  MAX_DIMENSIONS,
  MAX_FILTERS,
  MAX_FILTER_VALUES,
  MAX_LIMIT,
  MAX_MEASURES,
  MAX_ORDER,
  MAX_VALUE_LENGTH,
  SUB_FIELDS,
  UNSCOPED_VIEWS,
  type ExplorerColumn,
  type ExplorerFilter,
  type ExplorerMember,
  type ExplorerQuery,
  type ExplorerSchema,
  type ExplorerView,
  type Granularity,
  type QueryError,
} from "./types";

/** An `equals` filter on one of these, or a short date range, keeps a query from scanning the whole history. */
const SCOPE_MEMBERS = new Set([...Object.keys(ENTITY_FILTERS), ...Object.keys(COMPANION_IDS).filter((name) => name !== "stage_name")]);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const stringList = (value: unknown): value is string[] => Array.isArray(value) && value.every((v) => typeof v === "string");

function parseDate(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  // Date.parse rolls 2026-02-31 over to March, the round trip rejects it.
  return Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value ? null : time;
}

function validateMembers(raw: unknown, known: ExplorerMember[], field: "measures" | "dimensions", max: number, errors: QueryError[]): string[] {
  if (!stringList(raw)) {
    errors.push({ field, code: "invalid" });
    return [];
  }
  const names = [...new Set(raw)];
  if (names.length > max) errors.push({ field, code: "tooMany" });
  if (names.some((name) => !known.some((member) => member.name === name))) errors.push({ field, code: "unknownMember" });
  return names;
}

function validateFilter(raw: unknown, index: number, view: ExplorerView, errors: QueryError[]): ExplorerFilter | null {
  const fail = (part: string, code: QueryError["code"]) => {
    errors.push({ field: `filters.${index}.${part}`, code });
    return null;
  };
  if (!isRecord(raw)) return fail("member", "invalid");
  const member = [...view.dimensions, ...view.measures].find((m) => m.name === raw.member);
  if (!member) return fail("member", raw.member ? "unknownMember" : "required");
  const operator = typeof raw.operator === "string" ? raw.operator : "";
  if (!(FILTER_OPERATORS[member.type] as readonly string[]).includes(operator)) return fail("operator", "operator");
  if (operator === "set" || operator === "notSet") return { member: member.name, operator, values: [] };

  if (!stringList(raw.values)) return fail("values", "valueRequired");
  const values = raw.values.map((value) => value.trim());
  if (values.length === 0 || values.some((value) => !value)) return fail("values", "valueRequired");
  if (values.length > MAX_FILTER_VALUES) return fail("values", "tooMany");
  if (values.some((value) => value.length > MAX_VALUE_LENGTH)) return fail("values", "valueTooLong");

  if (member.type === "number" && values.some((value) => !Number.isFinite(Number(value)))) return fail("values", "number");
  if (member.type === "boolean" && values.some((value) => value !== "true" && value !== "false")) return fail("values", "invalid");
  if (member.type === "time") {
    if (values.length !== 2) return fail("values", "valueRequired");
    const [from, to] = values.map(parseDate);
    if (from === null || to === null) return fail("values", "date");
    if (from! > to!) return fail("values", "dateOrder");
  }
  return { member: member.name, operator, values };
}

function isScoped(filters: ExplorerFilter[]): boolean {
  return filters.some((filter) => {
    if (filter.operator === "equals") return SCOPE_MEMBERS.has(filter.member);
    if (filter.operator !== "inDateRange") return false;
    const [from, to] = filter.values.map(parseDate);
    return from !== null && to !== null && (to! - from!) / 86_400_000 <= MAX_DATE_RANGE_DAYS;
  });
}

export type ValidatedQuery = { ok: true; query: ExplorerQuery } | { ok: false; errors: QueryError[] };

/** The argument comes straight from the client: every part is checked, and every problem is reported on its field. */
export function validateQuery(input: unknown, schema: ExplorerSchema): ValidatedQuery {
  if (!isRecord(input)) return { ok: false, errors: [{ field: "view", code: "invalid" }] };
  const view = schema.find((v) => v.name === input.view);
  if (!view) return { ok: false, errors: [{ field: "view", code: "invalid" }] };

  const errors: QueryError[] = [];
  const selectable = view.dimensions.filter((d) => !HIDDEN_DIMENSIONS.includes(d.name));
  const measures = validateMembers(input.measures, view.measures, "measures", MAX_MEASURES, errors);
  const dimensions = validateMembers(input.dimensions, selectable, "dimensions", MAX_DIMENSIONS, errors);
  if (errors.length === 0 && measures.length === 0 && dimensions.length === 0) errors.push({ field: "measures", code: "required" });

  const groupsByTime = dimensions.some((name) => selectable.find((d) => d.name === name)?.type === "time");
  const granularity = typeof input.granularity === "string" ? input.granularity : "";
  if (groupsByTime && !(GRANULARITIES as readonly string[]).includes(granularity)) errors.push({ field: "granularity", code: "invalid" });

  let filters: ExplorerFilter[] = [];
  if (!Array.isArray(input.filters)) errors.push({ field: "filters", code: "invalid" });
  else if (input.filters.length > MAX_FILTERS) errors.push({ field: "filters", code: "tooMany" });
  else filters = input.filters.map((raw, index) => validateFilter(raw, index, view, errors)).filter((f): f is ExplorerFilter => f !== null);

  const order: ExplorerQuery["order"] = [];
  if (input.order !== null && input.order !== undefined) {
    // Sortable: the columns, and the sub fields of the groupings.
    const sortable = new Set([
      ...measures,
      ...dimensions,
      ...dimensions.flatMap((name) => (SUB_FIELDS[name] ?? []).filter((sub) => view.dimensions.some((d) => d.name === sub))),
    ]);
    if (!Array.isArray(input.order)) errors.push({ field: "order", code: "invalid" });
    else if (input.order.length > MAX_ORDER) errors.push({ field: "order", code: "tooMany" });
    else {
      for (const raw of input.order) {
        const item = isRecord(raw) ? raw : {};
        const valid = typeof item.member === "string" && sortable.has(item.member) && (item.direction === "asc" || item.direction === "desc");
        if (!valid) errors.push({ field: "order", code: "invalid" });
        else if (order.some((o) => o.member === item.member)) errors.push({ field: "order", code: "duplicate" });
        else order.push({ member: item.member as string, direction: item.direction as "asc" | "desc" });
      }
    }
  }

  const limit = input.limit;
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) errors.push({ field: "limit", code: "limit" });

  if (errors.length === 0 && !UNSCOPED_VIEWS.includes(view.name) && !isScoped(filters)) errors.push({ field: "filters", code: "scope" });
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, query: { view: view.name, measures, dimensions, granularity, filters, order, limit: limit as number } };
}

export type CubeQuery = {
  measures: string[];
  dimensions: string[];
  timeDimensions: { dimension: string; granularity: Granularity }[];
  filters: { member: string; operator: string; values?: string[] }[];
  order: [string, "asc" | "desc"][];
  limit: number;
};

/** Cube query of a validated query, plus the columns to show and the response key of each. */
export function buildCubeQuery(query: ExplorerQuery, schema: ExplorerSchema): { cubeQuery: CubeQuery; columns: ExplorerColumn[] } {
  const view = schema.find((v) => v.name === query.view)!;
  const full = (member: string) => `${view.name}.${member}`;
  const typeOf = (name: string) => [...view.dimensions, ...view.measures].find((m) => m.name === name)!.type;
  const keyOf = (name: string) => (typeOf(name) === "time" && query.dimensions.includes(name) ? `${full(name)}.${query.granularity}` : full(name));

  // A sub field sorted on but not chosen is added to the grouping: it never splits a group.
  const sub = query.order.map((o) => o.member).filter((name) => !query.measures.includes(name) && !query.dimensions.includes(name));
  const plain = [...query.dimensions, ...sub].filter((name) => typeOf(name) !== "time");
  const companions = plain.flatMap((name) => (view.dimensions.some((d) => d.name === COMPANION_IDS[name]) ? [COMPANION_IDS[name]!] : []));

  return {
    cubeQuery: {
      measures: query.measures.map(full),
      dimensions: [...new Set([...plain, ...companions])].map(full),
      timeDimensions: query.dimensions
        .filter((name) => typeOf(name) === "time")
        .map((name) => ({ dimension: full(name), granularity: query.granularity as Granularity })),
      filters: query.filters.map(({ member, operator, values }) => ({ member: full(member), operator, ...(values.length ? { values } : {}) })),
      order: query.order.map((o) => [keyOf(o.member), o.direction]),
      limit: query.limit,
    },
    columns: [
      ...[...query.dimensions, ...sub].map((member) => ({ key: keyOf(member), member, type: typeOf(member), kind: "dimension" as const })),
      ...query.measures.map((member) => ({ key: keyOf(member), member, type: typeOf(member), kind: "measure" as const })),
    ],
  };
}
