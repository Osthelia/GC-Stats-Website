/**
 * GC-Stats - organization-access-service
 *
 * Add/update/remove organization_access grants, applying the rules from
 * organization-access-rules.ts. Who is a member, and who is owner, lives in
 * Osthelia ID: each change is made there first, then the local copy is
 * refreshed from the organization it answers, as its webhook would. The roles
 * a member holds stay here. Shared by admin and /dashboard callers, which only
 * differ in the permission required to reach these functions.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { organizationAccess, organizationAccessRoles, users } from "@gc-stats/db";
import { ErrorCode, OstheliaError, type Organization } from "@osthelia/auth/server";
import { logActivity } from "@/lib/activity-log";
import { ostheliaServer } from "@/lib/osthelia";
import { syncOrganizationCopy } from "@/lib/osthelia-organizations";
import { assertRolesGrantable, assertCanModifyGrant, type AccessRoleSelection } from "@/lib/organization-access-rules";

export type { AccessRoleSelection } from "@/lib/organization-access-rules";

const memberErrors: Partial<Record<string, string>> = {
  [ErrorCode.USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION]: "alreadyHasAccess",
  [ErrorCode.USER_NOT_FOUND]: "userNotFound",
  [ErrorCode.ORGANIZATION_OWNERSHIP_REQUIRED]: "lastOwner",
  [ErrorCode.MEMBER_NOT_FOUND]: "notFound",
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

  const refused = await changeMembership(() => ostheliaServer.organizations.addMember(String(organizationId), userId, roleOf(selection)));
  if (refused) return { ok: false, fieldErrors: { user: refused } };

  await db.transaction(async (tx) => {
    if (!selection.isOwner && selection.roleIds.length > 0) {
      await tx.insert(organizationAccessRoles).values(selection.roleIds.map((roleId) => ({ organizationId, userId, roleId })));
    }
    await logActivity(
      {
        subject: "organization",
        subjectId: organizationId,
        event: "updated",
        description: `Granted dashboard access to user ${userId} on organization #${organizationId}`,
        actorUserId,
        properties: { section: "access", userId, isOwner: selection.isOwner, roleIds: selection.roleIds },
      },
      tx,
    );
  });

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

  if (existing.isOwner !== selection.isOwner) {
    const refused = await changeMembership(() => ostheliaServer.organizations.updateMemberRole(String(organizationId), existing.userId, roleOf(selection)));
    if (refused) return { ok: false, fieldErrors: { role: refused } };
  }

  await db.transaction(async (tx) => {
    await tx
      .delete(organizationAccessRoles)
      .where(and(eq(organizationAccessRoles.organizationId, organizationId), eq(organizationAccessRoles.userId, existing.userId)));
    if (!selection.isOwner && selection.roleIds.length > 0) {
      await tx.insert(organizationAccessRoles).values(selection.roleIds.map((roleId) => ({ organizationId, userId: existing.userId, roleId })));
    }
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
  const refused = await changeMembership(() => ostheliaServer.organizations.removeMember(String(organizationId), existing.userId));
  if (refused) return { ok: false, error: refused };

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
