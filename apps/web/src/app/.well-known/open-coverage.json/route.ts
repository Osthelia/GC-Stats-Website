/**
 * GC-Stats - open-coverage.json
 *
 * Open Coverage discovery document: the public key and the events address of
 * GC Stats. A tournament site reads it when GC Stats calls it, to check the signature.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { EVENTS, VERSION, type Discovery } from "@osthelia/open-coverage";
import { openCoverageConfig, otherKeys } from "@/lib/open-coverage/config";

export const dynamic = "force-dynamic";

export function GET() {
  const config = openCoverageConfig();
  if (!config) return Response.json({ error: "not_found" }, { status: 404 });
  const document: Discovery = {
    version: VERSION,
    keys: [{ id: config.key.id, alg: "ed25519" as const, publicKey: config.key.publicKey }, ...otherKeys().filter((k) => k.id !== config.key.id)].slice(0, 10),
    platform: { name: "GC Stats", eventsUrl: config.eventsUrl, events: [...EVENTS] },
  };
  return Response.json(document, { headers: { "Cache-Control": "public, max-age=300" } });
}
