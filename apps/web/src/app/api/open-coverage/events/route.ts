/**
 * GC-Stats - route
 *
 * Events of the followed tournament sites, signed with their published keys.
 * An event only marks the link as changed, the job reads the snapshot again.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eventReceiver } from "@osthelia/open-coverage";
import { ALLOW_LOCALHOST, openCoverageConfig, siteDocuments } from "@/lib/open-coverage/config";
import { isFollowedSite, markStale } from "@/lib/open-coverage/sync";
import { readBody } from "@/lib/read-body";

export const dynamic = "force-dynamic";

// A bracket.updated event carries the whole bracket
const MAX_BODY_BYTES = 5 * 1024 * 1024;

export async function POST(request: Request) {
  const config = openCoverageConfig();
  if (!config) return Response.json({ error: "not_found" }, { status: 404 });
  const body = await readBody(request, MAX_BODY_BYTES);
  if (body === null) return Response.json({ error: "payload_too_large" }, { status: 413 });

  const receive = eventReceiver({ eventsUrl: config.eventsUrl, isFollowed: isFollowedSite, documents: siteDocuments, allowLocalhost: ALLOW_LOCALHOST });
  const received = await receive(Object.fromEntries(request.headers), body);
  if (!received.ok) return Response.json({ error: received.error }, { status: received.status });
  if (received.event) await markStale(received.site, received.event.tournamentId);
  return new Response(null, { status: received.status });
}
