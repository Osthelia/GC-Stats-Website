/**
 * GC-Stats - osthelia-migration/cipher
 *
 * Osthelia ID's encryption for 2FA secrets and backup codes: Better Auth's
 * own symmetric encryption, keyed with Osthelia ID's BETTER_AUTH_SECRET.
 * better-auth is pinned to the version the Osthelia ID server runs.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */
import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import type { OstheliaCipher } from "./export";

/** Values are written without a key-version prefix: Osthelia ID reads those with BETTER_AUTH_SECRET. */
export function ostheliaCipher(secret: string): OstheliaCipher {
  if (secret.length < 32) throw new Error("Osthelia ID's BETTER_AUTH_SECRET has at least 32 characters");
  return {
    encrypt: (data) => symmetricEncrypt({ key: secret, data }),
    decrypt: (data) => symmetricDecrypt({ key: secret, data }),
  };
}
