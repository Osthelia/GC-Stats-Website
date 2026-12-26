/**
 * GC-Stats - auth session route
 *
 * What useSession() of next-auth fetches: the Osthelia ID session, in the shape
 * the client components use. The layouts seed that cache, but it is dropped
 * when a provider remounts (React does so on every load in development) and
 * update() reads it again.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

async function sessionResponse() {
  // next-auth reads an empty object as signed out.
  return Response.json((await getSession()) ?? {}, { headers: { "Cache-Control": "private, no-store" } });
}

export const GET = sessionResponse;
// update() posts its data: the account is changed through Osthelia ID, so it is only read again.
export const POST = sessionResponse;
