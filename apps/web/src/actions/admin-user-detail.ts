/**
 * GC-Stats - admin-user-detail
 *
 * Admin actions on a single user. Account security (2FA, sessions) is managed
 * on Osthelia.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { eq } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { users, PERMISSIONS } from "@gc-stats/db";
import { requireActorPermission } from "@/lib/rbac";
import { logAccountActivity } from "@/lib/account-activity-log";

async function requireUsersManageActor(): Promise<Awaited<ReturnType<typeof requireActorPermission>>> {
  // Re-checked here, not just relied on from the /admin layout guard — a
  // server action is reachable as its own POST endpoint regardless of which
  // page rendered the form that calls it. These are account-security support
  // actions (lockout recovery, revoking a compromised session/key), kept
  // behind a dedicated permission separate from usersView (read-only list).
  return requireActorPermission(PERMISSIONS.usersManage);
}

export type ActionResult = { ok: true } | { ok: false; error: "notFound" | "protectedTarget" };

/** Early access to the Data Explorer: the platform budget is split between the users who have it. */
export async function setUserDataExplorerAccess(userId: string, enabled: boolean): Promise<ActionResult> {
  const actor = await requireUsersManageActor();

  const [existing] = await db.select({ id: users.id, enabled: users.dataExplorerEnabled }).from(users).where(eq(users.id, userId)).limit(1);
  if (!existing) return { ok: false, error: "notFound" };

  await db
    .update(users)
    .set({ dataExplorerEnabled: enabled === true })
    .where(eq(users.id, userId));
  await logAccountActivity({
    userId,
    actorUserId: actor.userId,
    event: "updated",
    description: enabled === true ? "Data Explorer access granted" : "Data Explorer access removed",
    changes: { dataExplorerEnabled: { old: existing.enabled, new: enabled === true } },
    properties: { section: "dataExplorerAccess" },
  });
  return { ok: true };
}

/** Individual "can author news" grant, independent of any organization — the other way to get it is through an organization's own organization.news.edit/publish permission (organization_access + organization_role_permissions). See schema/auth.ts's users.isAuthor comment. */
export async function setUserAuthorAccess(userId: string, isAuthor: boolean): Promise<ActionResult> {
  const actor = await requireUsersManageActor();

  const [existing] = await db.select({ id: users.id, isAuthor: users.isAuthor }).from(users).where(eq(users.id, userId)).limit(1);
  if (!existing) return { ok: false, error: "notFound" };

  await db.update(users).set({ isAuthor }).where(eq(users.id, userId));
  await logAccountActivity({
    userId,
    actorUserId: actor.userId,
    event: "updated",
    description: isAuthor ? "Author access granted" : "Author access removed",
    changes: { isAuthor: { old: existing.isAuthor, new: isAuthor } },
    properties: { section: "authorAccess" },
  });
  return { ok: true };
}
