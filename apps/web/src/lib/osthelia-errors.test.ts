/**
 * GC-Stats - osthelia-errors.test
 *
 * Tests for osthelia-errors.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ErrorCode } from "@osthelia/auth/client";
import { describe, expect, it } from "vitest";
import { routing } from "@/i18n/routing";
import { OSTHELIA_ERROR_KEYS, ostheliaErrorKey } from "./osthelia-errors";

const dir = join(__dirname, "../messages");
const locales = routing.locales.map((locale) => `${locale}.json`);

const has = (messages: unknown, key: string) => {
  const value = key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], messages);
  return typeof value === "string" && value.length > 0;
};

describe("osthelia error messages", () => {
  it("maps known codes", () => {
    expect(ostheliaErrorKey({ code: "INVALID_EMAIL_OR_PASSWORD", status: 401 })).toBe("auth.error.invalid-credentials");
    expect(ostheliaErrorKey({ code: "ORGANIZATION_NOT_FOUND", status: 404 })).toBe("auth.errors.notFound");
  });

  it("falls back without a code", () => {
    expect(ostheliaErrorKey({ status: 0 })).toBe("auth.errors.network");
    expect(ostheliaErrorKey({ status: 429 })).toBe("auth.error.too-many-attempts");
    expect(ostheliaErrorKey({ status: 500 })).toBe("auth.error.unknown");
    expect(ostheliaErrorKey(null)).toBe("auth.error.unknown");
  });

  it("gives every error code a message in every locale", () => {
    expect(locales.length).toBeGreaterThan(1);
    const keys = new Set(Object.values(ErrorCode).map((code) => ostheliaErrorKey({ code, status: 400 })));
    for (const key of OSTHELIA_ERROR_KEYS) keys.add(key);
    for (const locale of locales) {
      const messages = JSON.parse(readFileSync(join(dir, locale), "utf8"));
      for (const key of keys) expect(has(messages, key), `${locale}: ${key}`).toBe(true);
    }
  });
});
