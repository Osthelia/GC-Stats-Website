/**
 * GC-Stats - sync-organizations
 *
 * Scheduled jobs for the organizations shared with Osthelia ID: link the ones not linked yet, and read them all again
 * in case a webhook was lost.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, asc, eq, isNotNull, isNull, or, inArray, sql } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { organizationRoles, organizations } from "@gc-stats/db";
import { linkOrganization } from "@/lib/osthelia-organizations";
import { logError } from "@/lib/monitoring/log-error";

const LINKS_PER_RUN = 50;

/** One failure doesn't stop the others: the organization is tried again at the next run. */
async function linkAll(ids: number[]): Promise<number> {
  let done = 0;
  for (const id of ids) {
    try {
      await linkOrganization(id);
      done++;
    } catch (error) {
      logError("[organizations] #%d not synced with Osthelia ID", id, error);
    }
  }
  return done;
}

/** Organizations without an Osthelia ID, or with roles or members not sent there yet. */
export async function linkOrganizations(): Promise<string> {
  const pending = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(
      and(
        isNull(organizations.ostheliaDeletedAt),
        or(
          isNull(organizations.ostheliaId),
          eq(organizations.ostheliaLinkPending, true),
          inArray(organizations.id, db.select({ id: organizationRoles.organizationId }).from(organizationRoles).where(isNull(organizationRoles.ostheliaId))),
        ),
      ),
    )
    // In no order, so that ones that keep failing don't hold the others back.
    .orderBy(sql`random()`)
    .limit(LINKS_PER_RUN);
  if (pending.length === 0) return "no organization to link";
  return `linked ${await linkAll(pending.map(({ id }) => id))}/${pending.length} organizations`;
}

export async function resyncOrganizations(): Promise<string> {
  const linked = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(and(isNotNull(organizations.ostheliaId), isNull(organizations.ostheliaDeletedAt)))
    .orderBy(asc(organizations.id));
  if (linked.length === 0) return "no organization to sync";
  return `synced ${await linkAll(linked.map(({ id }) => id))}/${linked.length} organizations`;
}
