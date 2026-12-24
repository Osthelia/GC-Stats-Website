/**
 * GC-Stats - data-explorer guarded-fetch
 *
 * The request made to an address chosen by a user (custom model endpoint,
 * external template picture): https only, private addresses refused at connection time, no redirect
 * followed and a capped response. Server only.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import https from "node:https";
import { guardedLookup, validateWebhookUrl } from "@/lib/webhooks/url-guard";

// Some providers list hundreds of models.
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;

export type GuardedRequest = { method: "GET" | "POST"; headers: Record<string, string>; body?: string; timeoutMs: number; maxBytes?: number };

export function guardedFetch(url: string, { method, headers, body, timeoutMs, maxBytes = MAX_RESPONSE_BYTES }: GuardedRequest): Promise<Response> {
  return new Promise((resolve, reject) => {
    // Checked again here: a literal IP address never goes through the lookup.
    const checked = validateWebhookUrl(url);
    if (!checked.ok) return reject(new Error(`Refused address: ${checked.error}`));

    const parsed = new URL(checked.url);

    const fail = (error: Error) => {
      clearTimeout(deadline);
      reject(error);
    };
    const request = https.request(
      {
        protocol: "https:",
        hostname: parsed.hostname,
        port: parsed.port || undefined,
        path: `${parsed.pathname}${parsed.search}`,
        method,
        lookup: guardedLookup,
        headers: { ...headers, ...(body === undefined ? {} : { "content-length": String(Buffer.byteLength(body)) }) },
      },
      (response) => {
        const chunks: Buffer[] = [];
        let received = 0;
        response.on("data", (chunk: Buffer) => {
          received += chunk.length;
          if (received > maxBytes) return void request.destroy(new Error("response too large"));
          chunks.push(chunk);
        });
        response.on("error", fail);
        response.on("end", () => {
          clearTimeout(deadline);
          const status = response.statusCode ?? 502;
          try {
            resolve(new Response([204, 205, 304].includes(status) ? null : new Uint8Array(Buffer.concat(chunks)), { status }));
          } catch (error) {
            reject(error);
          }
        });
      },
    );
    // Same name as the abort of fetch, the callers tell a timeout apart by it.
    const deadline = setTimeout(() => request.destroy(Object.assign(new Error("timeout"), { name: "TimeoutError" })), timeoutMs);
    request.on("error", fail);
    request.end(body);
  });
}
