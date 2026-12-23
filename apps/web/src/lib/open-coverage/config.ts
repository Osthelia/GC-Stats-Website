/**
 * GC-Stats - open-coverage config
 *
 * Identity of GC Stats as an Open Coverage platform: its origin (SITE_URL) and
 * its Ed25519 signing key. Null until the key is configured or when the site is
 * not served over https (http://localhost is accepted in development when asked for), the
 * feature is then off.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { createPrivateKey, createPublicKey } from "node:crypto";
import { Documents, isOrigin, type KeyPair } from "@osthelia/open-coverage";

// DER header of a PKCS8 Ed25519 private key, followed by the 32 bytes of the seed
const PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");

// Local development only, off unless asked for: the specification forbids it in production
export const ALLOW_LOCALHOST = process.env.NODE_ENV !== "production" && process.env.GCS_OPEN_COVERAGE_ALLOW_LOCALHOST === "1";

export type OpenCoverageConfig = { origin: string; key: KeyPair; eventsUrl: string };

// Other keys to publish while rotating, from GCS_OPEN_COVERAGE_OTHER_KEYS: "id:publicKey" separated by commas
export function otherKeys(): { id: string; alg: "ed25519"; publicKey: string }[] {
  return (process.env.GCS_OPEN_COVERAGE_OTHER_KEYS ?? "").split(",").flatMap((entry) => {
    const found = /^\s*([A-Za-z0-9._-]{1,64}):([A-Za-z0-9+/]{43}=)\s*$/.exec(entry);
    return found ? [{ id: found[1]!, alg: "ed25519" as const, publicKey: found[2]! }] : [];
  });
}

export function openCoverageConfig(): OpenCoverageConfig | null {
  const id = process.env.GCS_OPEN_COVERAGE_KEY_ID?.trim();
  const privateKey = process.env.GCS_OPEN_COVERAGE_PRIVATE_KEY?.trim();
  const siteUrl = process.env.SITE_URL;
  if (!id || !privateKey || !siteUrl) return null;

  const seed = Buffer.from(privateKey, "base64");
  if (seed.length !== 32 || !URL.canParse(siteUrl)) return null;
  const { origin } = new URL(siteUrl);
  if (!isOrigin(origin, ALLOW_LOCALHOST)) return null;

  const secret = createPrivateKey({ key: Buffer.concat([PKCS8_PREFIX, seed]), format: "der", type: "pkcs8" });
  const publicKey = Buffer.from(createPublicKey(secret).export({ format: "jwk" }).x!, "base64url").toString("base64");
  return { origin, key: { id, privateKey, publicKey }, eventsUrl: `${origin}/api/open-coverage/events` };
}

// Discovery documents of the sites, cached for one hour by the SDK
export const siteDocuments = new Documents(undefined, { allowLocalhost: ALLOW_LOCALHOST });
