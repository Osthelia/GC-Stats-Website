/**
 * GC-Stats - osthelia-roles
 *
 * Global roles come from Osthelia ID groups: a member of the group
 * `<site slug>:<role.groupSlug>` holds that role. `user_roles` is a local copy.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, inArray, isNull } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { roles, userRoles, users } from "@gc-stats/db";
import { logAccountActivity } from "@/lib/account-activity-log";
import { ostheliaServer } from "@/lib/osthelia";
import { mirrorOstheliaUser } from "@/lib/osthelia-user-mirror";

// Osthelia ID only tells a site the groups named after its slug. Another instance of GC-Stats on the same Osthelia ID
// (staging) is a site of its own, with its own slug and so its own groups.
export const GROUP_PREFIX = `${process.env.OSTHELIA_ID_SITE_SLUG || "gc-stats"}:`;

/** A group slug for a new role, derived from its name. It stays when the role is renamed. */
export async function freeGroupSlug(name: string): Promise<string> {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 40)
      .replace(/^-+|-+$/g, "") || "role";
  let slug = base;
  for (let next = 2; (await db.select({ id: roles.id }).from(roles).where(eq(roles.groupSlug, slug)).limit(1)).length; next++) {
    slug = `${base}-${next}`;
  }
  return slug;
}

/**
 * Replaces the user's global roles with those of their current groups. The
 * groups are read again rather than taken from the webhook, so a late delivery
 * never gives back a removed role.
 */
export async function syncOstheliaRoles(userId: string): Promise<void> {
  const { groups } = await ostheliaServer.groups.ofUser(userId);
  const slugs = groups.filter((group) => group.startsWith(GROUP_PREFIX)).map((group) => group.slice(GROUP_PREFIX.length));

  const [known] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
  if (!known) {
    if (!slugs.length) return;
    const [profile] = await ostheliaServer.profiles.byIds([userId]);
    if (!profile) return;
    await mirrorOstheliaUser(profile);
  }

  await db.transaction(async (tx) => {
    const wanted = slugs.length
      ? await tx
          .select({ id: roles.id })
          .from(roles)
          .where(and(eq(roles.scopeType, "global"), inArray(roles.groupSlug, slugs)))
      : [];
    const scope = and(eq(userRoles.userId, userId), isNull(userRoles.scopeId));
    const current = await tx.select({ id: userRoles.roleId }).from(userRoles).where(scope);
    const before = current.map((role) => role.id).sort((a, b) => a - b);
    const after = wanted.map((role) => role.id).sort((a, b) => a - b);
    if (before.join() === after.join()) return;

    await tx.delete(userRoles).where(scope);
    if (after.length) await tx.insert(userRoles).values(after.map((roleId) => ({ userId, roleId, scopeId: null })));
    await logAccountActivity(
      {
        userId,
        event: "updated",
        description: "Roles updated from Osthelia groups",
        changes: { roleIds: { old: before, new: after } },
        properties: { section: "roles" },
      },
      tx,
    );
  });
}
