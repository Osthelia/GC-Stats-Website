/**
 * GC-Stats - organization-access-service
 *
 * Add/update/remove organization_access grants, applying the rules from
 * organization-access-rules.ts. Who is a member, and who is owner, lives in
 * Osthelia ID: each change is made there first, then the local copy is
 * refreshed from the organization it answers, as its webhook would. The roles
 * a member holds are shared there too. Shared by admin and /dashboard callers, which only
 * differ in the permission required to reach these functions.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, inArray } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { organizationAccess, organizationAccessRoles, organizationRoles, organizations, users } from "@gc-stats/db";
import { ErrorCode, OstheliaError, type Organization } from "@osthelia/auth/server";
import { logActivity } from "@/lib/activity-log";
import { ostheliaServer } from "@/lib/osthelia";
import { linkedOrganizationId, syncOrganizationCopy } from "@/lib/osthelia-organizations";
import { isDeletedInOsthelia } from "@/lib/organization-access-data";
import { assertRolesGrantable, assertCanModifyGrant, type AccessRoleSelection } from "@/lib/organization-access-rules";
import { logError } from "@/lib/monitoring/log-error";

export type { AccessRoleSelection } from "@/lib/organization-access-rules";

const memberErrors: Partial<Record<string, string>> = {
  [ErrorCode.USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION]: "alreadyHasAccess",
  [ErrorCode.USER_NOT_FOUND]: "userNotFound",
  [ErrorCode.ORGANIZATION_OWNERSHIP_REQUIRED]: "lastOwner",
  [ErrorCode.MEMBER_NOT_FOUND]: "notFound",
  [ErrorCode.ROLE_NOT_FOUND]: "invalidRole",
  [ErrorCode.ORGANIZATION_NOT_FOUND]: "organizationNotFound",
};

/** Makes a membership change in Osthelia ID and refreshes the local copy. Answers the error key of a refused change; anything else is thrown. */
async function changeMembership(change: () => Promise<Organization>): Promise<string | null> {
  let organization: Organization;
  try {
    organization = await change();
  } catch (error) {
    const key = error instanceof OstheliaError ? memberErrors[error.code] : undefined;
    if (key) return key;
    throw error;
  }
  await syncOrganizationCopy(organization);
  return null;
}

const roleOf = (selection: AccessRoleSelection) => (selection.isOwner ? "owner" : "member");

/** Replaces the roles a non-owner holds, given by their local numbers. */
async function setRoles(ostheliaId: string, userId: string, roleIds: number[]): Promise<string | null> {
  const roles = await db.select({ ostheliaId: organizationRoles.ostheliaId }).from(organizationRoles).where(inArray(organizationRoles.id, roleIds));
  return changeMembership(() =>
    ostheliaServer.organizations.setMemberRoles(
      ostheliaId,
      userId,
      roles.flatMap((role) => (role.ostheliaId ? [role.ostheliaId] : [])),
    ),
  );
}

/** True while the members wait for an owner: Osthelia ID doesn't have them yet, so their access only exists here. */
async function isLinkPending(organizationId: number): Promise<boolean> {
  const [row] = await db.select({ pending: organizations.ostheliaLinkPending }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  return !!row?.pending;
}

/** Replaces the roles of a member Osthelia ID doesn't have yet. They are sent there with the member. */
async function setLocalRoles(organizationId: number, userId: string, roleIds: number[]): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(organizationAccessRoles).where(and(eq(organizationAccessRoles.organizationId, organizationId), eq(organizationAccessRoles.userId, userId)));
    if (roleIds.length > 0) {
      await tx.insert(organizationAccessRoles).values([...new Set(roleIds)].map((roleId) => ({ organizationId, userId, roleId })));
    }
  });
}

export type AddAccessFieldErrors = Partial<Record<"user" | "role", string>>;
export type AddAccessResult = { ok: true } | { ok: false; fieldErrors: AddAccessFieldErrors };

/**
 * Shared by admin (actions/admin-organizations.ts, actorIsOwner always
 * true — an admin acting on organizations.manage-access is trusted with the
 * owner role too) and /dashboard (actions/dashboard-organizations.ts,
 * actorIsOwner = the caller's own membership) — the two callers only differ
 * in which permission they require before reaching this, see
 * requireActorPermission vs requireDashboardOrgActorPermission at each call
 * site. Mirrors lib/organization-membership-service.ts's split.
 */
export async function addOrganizationAccessEntry(
  organizationId: number,
  userId: string | null,
  selection: AccessRoleSelection,
  actorIsOwner: boolean,
  actorUserId: string,
): Promise<AddAccessResult> {
  const fieldErrors: AddAccessFieldErrors = {};
  if (!userId) fieldErrors.user = "required";
  const roleError = await assertRolesGrantable(organizationId, selection, actorIsOwner);
  if (roleError) fieldErrors.role = roleError;

  if (Object.keys(fieldErrors).length > 0 || !userId) return { ok: false, fieldErrors };

  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return { ok: false, fieldErrors: { user: "userNotFound" } };

  const [existing] = await db
    .select({ id: organizationAccess.id })
    .from(organizationAccess)
    .where(and(eq(organizationAccess.userId, userId), eq(organizationAccess.organizationId, organizationId)))
    .limit(1);
  if (existing) return { ok: false, fieldErrors: { user: "alreadyHasAccess" } };
  if (await isDeletedInOsthelia(organizationId)) return { ok: false, fieldErrors: { user: "organizationNotFound" } };

  const ostheliaId = await linkedOrganizationId(organizationId);
  const refused = await changeMembership(() => ostheliaServer.organizations.addMember(ostheliaId, userId, roleOf(selection)));
  // Osthelia ID only takes an owner as the first member.
  if (refused) return { ok: false, fieldErrors: { user: refused === "lastOwner" ? "ownerRequired" : refused } };

  const logGrant = (roleIds: number[]) =>
    logActivity({
      subject: "organization",
      subjectId: organizationId,
      event: "updated",
      description: `Granted dashboard access to user ${userId} on organization #${organizationId}`,
      actorUserId,
      properties: { section: "access", userId, isOwner: selection.isOwner, roleIds },
    });

  if (!selection.isOwner && selection.roleIds.length > 0) {
    // A member left without the roles asked for is removed again, so that the form can be sent again.
    const undo = async () => {
      try {
        const kept = await changeMembership(() => ostheliaServer.organizations.removeMember(ostheliaId, userId));
        if (!kept) return;
        console.error("[osthelia] organization #%d member %s kept without roles: %s", organizationId, userId, kept);
      } catch (error) {
        logError("[osthelia] organization #%d member %s kept without roles", organizationId, userId, error);
      }
      await logGrant([]);
    };

    let roleRefused: string | null;
    try {
      roleRefused = await setRoles(ostheliaId, userId, selection.roleIds);
    } catch (error) {
      await undo();
      throw error;
    }
    if (roleRefused) {
      await undo();
      return { ok: false, fieldErrors: { role: roleRefused } };
    }
  }

  await logGrant(selection.roleIds);
  return { ok: true };
}

export type AccessEntryFieldErrors = Partial<Record<"role", string>>;
export type AccessEntryResult = { ok: true } | { ok: false; fieldErrors: AccessEntryFieldErrors };

/** `checkCanModify` is false for admin callers (always trusted, never blocked by assertCanModifyGrant), true for /dashboard callers. */
export async function updateOrganizationAccessRolesEntry(
  organizationId: number,
  accessId: number,
  selection: AccessRoleSelection,
  actorIsOwner: boolean,
  checkCanModify: boolean,
  actorUserId: string,
): Promise<AccessEntryResult> {
  const fieldErrors: AccessEntryFieldErrors = {};
  const roleError = await assertRolesGrantable(organizationId, selection, actorIsOwner);
  if (roleError) fieldErrors.role = roleError;

  const [existing] = await db
    .select({ id: organizationAccess.id, userId: organizationAccess.userId, isOwner: organizationAccess.isOwner })
    .from(organizationAccess)
    .where(and(eq(organizationAccess.id, accessId), eq(organizationAccess.organizationId, organizationId)))
    .limit(1);
  if (!existing) return { ok: false, fieldErrors: { role: "notFound" } };

  if (!fieldErrors.role && checkCanModify) {
    const modifyError = assertCanModifyGrant(existing.isOwner, actorIsOwner);
    if (modifyError) fieldErrors.role = modifyError;
  }

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const ostheliaId = await linkedOrganizationId(organizationId);
  if (existing.isOwner !== selection.isOwner) {
    let refused = await changeMembership(() => ostheliaServer.organizations.updateMemberRole(ostheliaId, existing.userId, roleOf(selection)));
    // The first owner of an organization whose members are waiting for one.
    if (refused === "notFound" && selection.isOwner && (await isLinkPending(organizationId))) {
      refused = await changeMembership(() => ostheliaServer.organizations.addMember(ostheliaId, existing.userId, "owner"));
    }
    if (refused) return { ok: false, fieldErrors: { role: refused } };
  }
  if (!selection.isOwner) {
    let refused = await setRoles(ostheliaId, existing.userId, selection.roleIds);
    if (refused === "notFound" && (await isLinkPending(organizationId))) {
      await setLocalRoles(organizationId, existing.userId, selection.roleIds);
      refused = null;
    }
    if (refused) return { ok: false, fieldErrors: { role: refused } };
  }

  await db.transaction(async (tx) => {
    await logActivity(
      {
        subject: "organization",
        subjectId: organizationId,
        event: "updated",
        description: `Updated dashboard access of user ${existing.userId} on organization #${organizationId}`,
        actorUserId,
        changes: existing.isOwner !== selection.isOwner ? { isOwner: { old: existing.isOwner, new: selection.isOwner } } : undefined,
        properties: { section: "access", userId: existing.userId, isOwner: selection.isOwner, roleIds: selection.roleIds },
      },
      tx,
    );
  });

  return { ok: true };
}

export type AccessActionResult = { ok: true } | { ok: false; error: string };

export async function removeOrganizationAccessEntry(
  organizationId: number,
  accessId: number,
  actorIsOwner: boolean,
  checkCanModify: boolean,
  actorUserId: string,
): Promise<AccessActionResult> {
  const [existing] = await db
    .select({ id: organizationAccess.id, userId: organizationAccess.userId, isOwner: organizationAccess.isOwner })
    .from(organizationAccess)
    .where(and(eq(organizationAccess.id, accessId), eq(organizationAccess.organizationId, organizationId)))
    .limit(1);
  if (!existing) return { ok: false, error: "notFound" };

  if (checkCanModify) {
    const modifyError = assertCanModifyGrant(existing.isOwner, actorIsOwner);
    if (modifyError) return { ok: false, error: modifyError };
  }

  // The local copy loses the member, and their roles with it.
  const ostheliaId = await linkedOrganizationId(organizationId);
  const refused = await changeMembership(() => ostheliaServer.organizations.removeMember(ostheliaId, existing.userId));
  // Not a member there, as when the members are still being sent: only the access here is left to remove.
  if (refused === "notFound") await db.delete(organizationAccess).where(eq(organizationAccess.id, accessId));
  else if (refused) return { ok: false, error: refused };

  await logActivity({
    subject: "organization",
    subjectId: organizationId,
    event: "updated",
    description: `Revoked dashboard access of user ${existing.userId} on organization #${organizationId}`,
    actorUserId,
    properties: { section: "access", userId: existing.userId, wasOwner: existing.isOwner },
  });
  return { ok: true };
}
