/**
 * GC-Stats - partner-api delete-key
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eq } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { apiKeys, webhookEndpoints } from "@gc-stats/db";

/** The row stays (inactive and hidden) so its traffic keeps counting, its webhooks are dropped. Callers check ownership, and pass their transaction as `client` to commit more with it. */
export async function softDeletePartnerKey(id: number, client: Pick<typeof db, "transaction"> = db): Promise<void> {
  await client.transaction(async (tx) => {
    await tx.update(apiKeys).set({ isActive: false, deletedAt: new Date() }).where(eq(apiKeys.id, id));
    await tx.delete(webhookEndpoints).where(eq(webhookEndpoints.apiKeyId, id));
  });
}
