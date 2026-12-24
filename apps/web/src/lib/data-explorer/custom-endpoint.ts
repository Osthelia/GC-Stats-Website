/**
 * GC-Stats - data-explorer custom-endpoint
 *
 * Shape of a custom OpenAI compatible endpoint as submitted by a user.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { validateWebhookUrl, type WebhookUrlError } from "@/lib/webhooks/url-guard";
import type { EndpointError } from "./types";

const URL_ERRORS: Record<WebhookUrlError, EndpointError> = {
  required: "urlRequired",
  tooLong: "urlTooLong",
  invalid: "urlInvalid",
  notHttps: "urlNotHttps",
  credentials: "urlCredentials",
  privateHost: "urlPrivate",
};

const MAX_MODEL_LENGTH = 200;

/** The base address, without the trailing path people tend to paste with it. */
export function parseBaseUrl(value: unknown): { ok: true; baseUrl: string } | { ok: false; error: EndpointError } {
  const checked = validateWebhookUrl(value);
  if (!checked.ok) return { ok: false, error: URL_ERRORS[checked.error] };
  const url = new URL(checked.url);
  if (url.search || url.hash) return { ok: false, error: "urlInvalid" };
  return {
    ok: true,
    baseUrl: url
      .toString()
      .replace(/\/+$/, "")
      .replace(/\/(chat\/completions|models)$/, ""),
  };
}

export function parseModelName(value: unknown): { ok: true; model: string } | { ok: false; error: EndpointError } {
  const model = typeof value === "string" ? value.trim() : "";
  if (!model) return { ok: false, error: "modelRequired" };
  if (model.length > MAX_MODEL_LENGTH || !/^[\x21-\x7e]+$/.test(model)) return { ok: false, error: "modelFormat" };
  return { ok: true, model };
}
