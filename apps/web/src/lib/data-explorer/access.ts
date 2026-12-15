/**
 * GC-Stats - data-explorer access
 *
 * Who can run Data Explorer queries: a signed in user with the early access
 * flag or allowed by an organization, and no active global suspension or ban.
 * Checked by the page and again by every query.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { sanctions, users } from "@gc-stats/db";
import { getCurrentUserId } from "@/lib/session";
import { getExplorerOrgs } from "./org-access";

export type ExplorerAccess = { ok: true; userId: string } | { ok: false; reason: "signedOut" | "notEnabled" | "sanctioned" };

export async function getExplorerAccess(): Promise<ExplorerAccess> {
  const userId = await getCurrentUserId();
  if (!userId) return { ok: false, reason: "signedOut" };

  const now = new Date();
  // Uncached pool: a removed access or a new ban applies to the very next query.
  const [[user], [sanction]] = await Promise.all([
    db.select({ enabled: users.dataExplorerEnabled }).from(users).where(eq(users.id, userId)).limit(1),
    db
      .select({ id: sanctions.id })
      .from(sanctions)
      .where(
        and(
          eq(sanctions.userId, userId),
          isNull(sanctions.teamId),
          isNull(sanctions.revokedAt),
          inArray(sanctions.type, ["suspension", "ban"]),
          sql`${sanctions.startsAt} <= ${now}`,
          or(isNull(sanctions.endsAt), gt(sanctions.endsAt, now)),
        ),
      )
      .limit(1),
  ]);

  if (sanction) return { ok: false, reason: "sanctioned" };
  if (!user?.enabled && (await getExplorerOrgs(userId)).length === 0) return { ok: false, reason: "notEnabled" };
  return { ok: true, userId };
}
