/**
 * GC-Stats - data-explorer cube
 *
 * Server side client of the Cube semantic layer (packages/cube): signed calls,
 * cached schema, bounded waits. Never import from a client component.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { createHmac } from "node:crypto";
import { EXPLORER_VIEWS, type ExplorerMember, type ExplorerRow, type ExplorerSchema, type MemberType } from "./types";
import type { CubeQuery } from "./query";

const REQUEST_TIMEOUT_MS = 30_000;
const TOKEN_TTL_SECONDS = 60;
const SCHEMA_TTL_MS = 5 * 60_000;

export class CubeError extends Error {
  constructor(
    message: string,
    /** Null when Cube could not be reached or is not configured. */
    readonly status: number | null,
  ) {
    super(message);
  }
}

export function signCubeToken(secret: string, now = Date.now()): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ exp: Math.floor(now / 1000) + TOKEN_TTL_SECONDS })}`;
  return `${unsigned}.${createHmac("sha256", secret).update(unsigned).digest("base64url")}`;
}

async function cubeFetch<T>(path: string, body?: object): Promise<T> {
  const secret = process.env.GCS_CUBE_API_SECRET;
  if (!secret) throw new CubeError("GCS_CUBE_API_SECRET is not set", null);
  const url = `${process.env.GCS_CUBE_URL || "http://127.0.0.1:4000"}/cubejs-api/v1/${path}`;
  const deadline = Date.now() + REQUEST_TIMEOUT_MS;

  // A query still running answers "Continue wait": the same call is repeated until it is ready.
  while (Date.now() < deadline) {
    let response: Response;
    let payload: (T & { error?: string }) | null;
    try {
      response = await fetch(url, {
        method: body ? "POST" : "GET",
        headers: { authorization: signCubeToken(secret), ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store",
        signal: AbortSignal.timeout(Math.max(deadline - Date.now(), 1)),
      });
      payload = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
    } catch (error) {
      throw new CubeError(`Cube request failed: ${error instanceof Error ? error.message : String(error)}`, null);
    }
    if (payload?.error === "Continue wait") continue;
    if (!response.ok || !payload || payload.error) throw new CubeError(payload?.error ?? `Cube responded ${response.status}`, response.status);
    return payload;
  }
  throw new CubeError("Cube query timed out", null);
}

type MetaMember = { name: string; type: MemberType; description?: string };
type Meta = { cubes: { name: string; description?: string; measures: MetaMember[]; dimensions: MetaMember[] }[] };

let cached: { at: number; schema: ExplorerSchema } | null = null;

export async function getExplorerSchema(): Promise<ExplorerSchema> {
  if (cached && Date.now() - cached.at < SCHEMA_TTL_MS) return cached.schema;
  const meta = await cubeFetch<Meta>("meta");
  const short = ({ name, type, description }: MetaMember): ExplorerMember => ({ name: name.slice(name.indexOf(".") + 1), type, description });
  const schema = EXPLORER_VIEWS.flatMap((name) => {
    const view = meta.cubes.find((c) => c.name === name);
    return view ? [{ name, description: view.description, measures: view.measures.map(short), dimensions: view.dimensions.map(short) }] : [];
  });
  if (schema.length === 0) throw new CubeError("Cube exposes none of the explorer views", null);
  cached = { at: Date.now(), schema };
  return schema;
}

export async function loadCubeRows(query: CubeQuery): Promise<ExplorerRow[]> {
  return (await cubeFetch<{ data: ExplorerRow[] }>("load", { query })).data;
}
