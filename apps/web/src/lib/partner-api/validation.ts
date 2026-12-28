/**
 * GC-Stats - partner-api validation
 *
 * Name and rate limit validation of partner keys and accounts, shared by /admin and /dashboard.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

export const PARTNER_RATE_LIMIT_MAX = 1_000_000;
export const PARTNER_KEY_NAME_MAX = 100;
export const PARTNER_WINDOW_MS = 60_000;

export type ApiKeyField = "clientName" | "rateLimit" | "scopes";
export type ApiKeyFieldError = "required" | "tooLong" | "invalid";
export type ApiKeyFieldErrors = Partial<Record<ApiKeyField, ApiKeyFieldError>>;
export type ApiKeyInput = { clientName: string; rateLimit: string };

/** Requests per minute typed in a form, empty means no limit (`null`). */
export function parseRateLimit(raw: unknown): { ok: true; value: number | null } | { ok: false } {
  if (typeof raw !== "string") return { ok: false };
  const trimmed = raw.trim();
  if (trimmed === "") return { ok: true, value: null };
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value <= 0 || value > PARTNER_RATE_LIMIT_MAX) return { ok: false };
  return { ok: true, value };
}

export function validateApiKeyInput(
  input: ApiKeyInput,
): { ok: true; value: { clientName: string; rateLimit: number | null } } | { ok: false; fieldErrors: ApiKeyFieldErrors } {
  const fieldErrors: ApiKeyFieldErrors = {};
  const clientName = typeof input?.clientName === "string" ? input.clientName.trim() : "";
  if (!clientName) fieldErrors.clientName = "required";
  else if (clientName.length > PARTNER_KEY_NAME_MAX) fieldErrors.clientName = "tooLong";

  const rateLimit = parseRateLimit(input?.rateLimit);
  if (!rateLimit.ok) fieldErrors.rateLimit = "invalid";

  if (Object.keys(fieldErrors).length > 0 || !rateLimit.ok) return { ok: false, fieldErrors };
  return { ok: true, value: { clientName, rateLimit: rateLimit.value } };
}
