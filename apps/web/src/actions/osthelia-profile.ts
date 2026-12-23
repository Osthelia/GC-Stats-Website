/**
 * GC-Stats - osthelia-profile
 *
 * Server action: brings the profile copy of the signed-in user up to date right after they saved it, so the pages that read the copy don't wait for the webhook.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { headers } from "next/headers";
import { ostheliaServer } from "@/lib/osthelia";
import { mirrorOstheliaUser } from "@/lib/osthelia-user-mirror";

export async function refreshProfileCopy(): Promise<void> {
  const session = await ostheliaServer.getSession(await headers());
  if (session) await ostheliaServer.ensureSiteUser(session, mirrorOstheliaUser);
}
