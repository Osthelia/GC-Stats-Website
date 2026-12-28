/**
 * GC-Stats - api-key-scopes
 *
 * What an API key may do beyond the public data routes. A key has no scope until
 * its owner grants one. Shared by the forms, the server actions and the API.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

export const API_KEY_SCOPES = ["data-explorer:query", "data-explorer:ask", "data-explorer:organizations"] as const;

export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

/** A scope that is useless, and refused, without another one. */
export const SCOPE_REQUIRES: Partial<Record<ApiKeyScope, ApiKeyScope>> = { "data-explorer:organizations": "data-explorer:ask" };

/** Questions are counted per person: the key of an organization can only hold these. */
export function availableScopes(owner: "user" | "organization"): readonly ApiKeyScope[] {
  return owner === "user" ? API_KEY_SCOPES : ["data-explorer:query"];
}

/** The scopes sent by a form, in the canonical order. `null` when one of them cannot be granted. */
export function parseApiKeyScopes(raw: unknown, owner: "user" | "organization"): ApiKeyScope[] | null {
  if (!Array.isArray(raw)) return null;
  const allowed = availableScopes(owner);
  if (!raw.every((scope) => allowed.includes(scope as ApiKeyScope))) return null;
  const scopes = allowed.filter((scope) => raw.includes(scope));
  return scopes.every((scope) => !SCOPE_REQUIRES[scope] || scopes.includes(SCOPE_REQUIRES[scope])) ? scopes : null;
}
