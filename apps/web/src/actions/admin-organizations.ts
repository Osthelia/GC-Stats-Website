/**
 * GC-Stats - admin-organizations
 *
 * Admin server actions for organizations: profile edits, member roster,
 * and access grants (which admin users can manage which organization).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { and, eq, ne, sum } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { organizations, organizationAccess, users, PERMISSIONS, ALL_ORGANIZATION_PERMISSIONS } from "@gc-stats/db";
import { ErrorCode, OstheliaError, type Organization } from "@osthelia/auth/server";
import { requireActorAccess, requireActorPermission } from "@/lib/rbac";
import { canOnOrganization, requireOrganizationActor } from "@/lib/organization-admin-access";
import { logActivity, diffChanges } from "@/lib/activity-log";
import { MAX_REQUESTS } from "@/lib/data-explorer/org-rules";
import { platformCredentials, platformMonthlyTotal } from "@/lib/data-explorer/quota";
import {
  validateOrganizationGames,
  validateOrganizationProfileInput,
  type OrganizationProfileInput,
  type OrganizationProfileFieldErrors,
} from "@/lib/organization-profile-validation";
import {
  addOrganizationAccessEntry,
  updateOrganizationAccessRolesEntry,
  removeOrganizationAccessEntry,
  type AccessRoleSelection,
  type AddAccessFieldErrors,
  type AddAccessResult,
  type AccessEntryFieldErrors,
  type AccessEntryResult,
  type AccessActionResult,
} from "@/lib/organization-access-service";
import {
  addOrganizationMemberEntry,
  updateOrganizationMemberEntry,
  deleteOrganizationMembershipEntry,
  type AddMemberResult,
  type MemberEntryResult,
  type MembershipActionResult,
  findOpenMemberConflicts,
} from "@/lib/organization-membership-service";
import type { GameSlug } from "@gc-stats/db/game";
import { createSharedOrganization, mergeSocials, removeSharedOrganization, sendSharedFields } from "@/lib/osthelia-organizations";
import { logError } from "@/lib/monitoring/log-error";

// Re-checked here, not just relied on from the /admin layout guard — server
// actions are reachable directly (as their own POST endpoint) regardless of
// which page rendered the form that calls them.
function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function uniqueSlugFrom(name: string): Promise<string> {
  const base = slugify(name) || "organization";
  let candidate = base;
  let suffix = 2;
  // Small dataset (a handful of organizations today) — a loop is simpler and
  // just as correct as a single clever query here.
  while (true) {
    const [existing] = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.slug, candidate)).limit(1);
    if (!existing) return candidate;
    candidate = `${base}-${suffix++}`;
  }
}

/** `ownerUserId` null creates an organization without an owner, to be claimed. */
export type CreateOrganizationInput = { name: string; games: string[]; ownerUserId: string | null };
export type CreateOrganizationField = "name" | "games" | "owner";
export type CreateOrganizationFieldErrors = Partial<Record<CreateOrganizationField, string>>;
export type CreateOrganizationResult = { ok: true; id: number } | { ok: false; fieldErrors: CreateOrganizationFieldErrors };

/** Quick-create from the admin organizations list — mirrors createTeam's shape (name required, everything else editable afterwards). Created in Osthelia ID first, with the chosen user as owner, if any. */
export async function createOrganization(input: CreateOrganizationInput): Promise<CreateOrganizationResult> {
  const { userId: actorUserId } = await requireActorAccess();

  const fieldErrors: CreateOrganizationFieldErrors = {};
  const name = input.name.trim();
  if (!name) fieldErrors.name = "required";
  else if (name.length > 255) fieldErrors.name = "tooLong";

  const { games, error: gamesError } = validateOrganizationGames(input.games);
  if (gamesError) fieldErrors.games = gamesError;
  else if (!(await canOnOrganization(actorUserId, PERMISSIONS.organizationsEdit, games))) fieldErrors.games = "forbidden";

  const { ownerUserId } = input;
  if (ownerUserId) {
    const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.id, ownerUserId)).limit(1);
    if (!owner) fieldErrors.owner = "userNotFound";
  }

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const slug = await uniqueSlugFrom(name);

  // Created in Osthelia ID first, with the chosen user as owner. Without one it waits to be claimed.
  let shared: Organization;
  try {
    shared = await createSharedOrganization({ name, slug }, ownerUserId);
  } catch (error) {
    if (error instanceof OstheliaError && error.code === ErrorCode.USER_NOT_FOUND) return { ok: false, fieldErrors: { owner: "userNotFound" } };
    // Only an organization without owner needs the `organizations:unclaimed` scope on the service key.
    if (!ownerUserId && error instanceof OstheliaError && error.code === ErrorCode.MISSING_SCOPE) {
      console.error("Osthelia ID refused an organization without owner: %s", error.message);
      return { ok: false, fieldErrors: { owner: "unclaimedUnavailable" } };
    }
    throw error;
  }
  const created = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(organizations)
      .values({ name: shared.name, slug, games, tags: [], socials: {}, maxPermissions: [], ostheliaId: shared.id })
      .returning({ id: organizations.id });
    if (!row) throw new Error("Insert returned no row");
    if (ownerUserId) await tx.insert(organizationAccess).values({ organizationId: row.id, userId: ownerUserId, isOwner: true });
    await logActivity(
      { subject: "organization", subjectId: row.id, event: "created", description: `Created organization #${row.id} (${name})`, actorUserId },
      tx,
    );
    return row;
  });

  return { ok: true, id: created.id };
}

export type { OrganizationProfileInput, OrganizationProfileField, OrganizationProfileFieldErrors } from "@/lib/organization-profile-validation";
export type AdminOrganizationProfileInput = OrganizationProfileInput & { games: string[] };
export type AdminOrganizationProfileFieldErrors = OrganizationProfileFieldErrors & { games?: string };
export type OrganizationProfileResult = { ok: true } | { ok: false; fieldErrors: AdminOrganizationProfileFieldErrors };

export async function updateOrganizationProfile(organizationId: number, input: AdminOrganizationProfileInput): Promise<OrganizationProfileResult> {
  const { userId: actorUserId } = await requireOrganizationActor(PERMISSIONS.organizationsEdit, organizationId);

  const [existing] = await db.select().from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  const validated = validateOrganizationProfileInput(input, existing?.socials);
  const { name, slug, countryCode, secondaryCountryCode, bio, liquipediaLink, socials, tags } = validated;
  const fieldErrors: AdminOrganizationProfileFieldErrors = validated.fieldErrors;
  const { games, error: gamesError } = validateOrganizationGames(input.games);
  if (gamesError) fieldErrors.games = gamesError;
  else if (!(await canOnOrganization(actorUserId, PERMISSIONS.organizationsEdit, games))) fieldErrors.games = "forbidden";

  if (!existing) return { ok: false, fieldErrors: { name: "notFound" } };

  if (!fieldErrors.slug) {
    const [slugTaken] = await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(and(eq(organizations.slug, slug), ne(organizations.id, organizationId)))
      .limit(1);
    if (slugTaken) fieldErrors.slug = "slugTaken";
  }

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const allSocials = mergeSocials(existing.socials, socials);
  await sendSharedFields(organizationId, existing, { name, socials: allSocials });

  const values = {
    name,
    slug,
    countryCode: countryCode || null,
    secondaryCountryCode: secondaryCountryCode || null,
    bio: bio || null,
    liquipediaLink: liquipediaLink || null,
    socials: allSocials,
    tags,
    games,
  };
  await db.transaction(async (tx) => {
    await tx.update(organizations).set(values).where(eq(organizations.id, organizationId));
    const changes = diffChanges(existing, values);
    if (Object.keys(changes).length > 0) {
      await logActivity(
        {
          subject: "organization",
          subjectId: organizationId,
          event: "updated",
          description: `Updated organization #${organizationId} (${name})`,
          actorUserId,
          changes,
        },
        tx,
      );
    }
  });

  return { ok: true };
}

export type UpdateMaxPermissionsResult = { ok: true } | { ok: false; error: "notFound" };

/** The "access" side of the 2-level org edit (content vs. access) — sets the ceiling /dashboard's per-organization role system (organization_role_permissions) can ever grant this organization's own members. */
export async function updateOrganizationMaxPermissions(organizationId: number, maxPermissions: string[]): Promise<UpdateMaxPermissionsResult> {
  const { userId: actorUserId } = await requireOrganizationActor(PERMISSIONS.organizationsManageAccess, organizationId);

  const [existing] = await db
    .select({ id: organizations.id, maxPermissions: organizations.maxPermissions })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  if (!existing) return { ok: false, error: "notFound" };

  const allowed = new Set<string>(ALL_ORGANIZATION_PERMISSIONS);
  const ceiling = [...new Set(maxPermissions)].filter((p) => allowed.has(p));

  await db.transaction(async (tx) => {
    await tx.update(organizations).set({ maxPermissions: ceiling }).where(eq(organizations.id, organizationId));
    const changes = diffChanges({ maxPermissions: existing.maxPermissions }, { maxPermissions: ceiling });
    if (Object.keys(changes).length > 0) {
      await logActivity(
        {
          subject: "organization",
          subjectId: organizationId,
          event: "updated",
          description: `Updated permission ceiling of organization #${organizationId}`,
          actorUserId,
          changes,
        },
        tx,
      );
    }
  });
  return { ok: true };
}

export type DeleteOrganizationResult = { ok: true } | { ok: false; error: "notFound" | "ostheliaUnavailable" };

/** Hard-deletes an organization. `organization_memberships` cascades and `production_credits.organization_id` is set null (schema) — no FK violation is expected here, unlike deleteTeam. */
export async function deleteOrganization(organizationId: number): Promise<DeleteOrganizationResult> {
  const { userId: actorUserId } = await requireOrganizationActor(PERMISSIONS.organizationsDelete, organizationId);

  const [existing] = await db
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  if (!existing) return { ok: false, error: "notFound" };

  // First there: a failure keeps the organization, rather than leaving it to come back.
  try {
    await removeSharedOrganization(organizationId);
  } catch (error) {
    logError("[organizations] #%d not removed from Osthelia ID", organizationId, error);
    return { ok: false, error: "ostheliaUnavailable" };
  }

  await db.transaction(async (tx) => {
    await tx.delete(organizations).where(eq(organizations.id, organizationId));
    await logActivity(
      {
        subject: "organization",
        subjectId: organizationId,
        event: "deleted",
        description: `Deleted organization #${organizationId} (${existing.name})`,
        actorUserId,
      },
      tx,
    );
  });
  return { ok: true };
}

export type {
  MembershipActionResult,
  AddMemberField,
  AddMemberFieldErrors,
  AddMemberResult,
  MemberEntryField,
  MemberEntryFieldErrors,
  MemberEntryResult,
} from "@/lib/organization-membership-service";

/** "Owner" (V1's Publisher owner) is just a membership row with role='owner' — no separate table, see packages/db/src/schema/people.ts::organizationMemberships. Business logic lives in organization-membership-service.ts, shared with /dashboard's own member actions (actions/dashboard-organizations.ts) — this wrapper only owns the admin permission check. */
export async function addOrganizationMember(
  game: GameSlug,
  organizationId: number,
  personId: number | null,
  role: string,
  from: string,
  until: string,
  confirmClose = false,
): Promise<AddMemberResult> {
  const { userId } = await requireActorPermission(PERMISSIONS.organizationsManageAccess, game);
  return addOrganizationMemberEntry(game, organizationId, personId, role, from, until, userId, confirmClose);
}

export async function updateOrganizationMember(
  game: GameSlug,
  membershipId: number,
  role: string,
  from: string,
  until: string,
  confirmClose = false,
): Promise<MemberEntryResult> {
  const { userId } = await requireActorPermission(PERMISSIONS.organizationsManageAccess, game);
  return updateOrganizationMemberEntry(game, membershipId, role, from, until, userId, undefined, confirmClose);
}

/** Whether a new ongoing entry of this role would close another open one (the form asks before saving). */
export async function hasOpenOrganizationMemberConflict(
  game: GameSlug,
  organizationId: number,
  personId: number,
  role: string,
  excludeMembershipId?: number,
): Promise<boolean> {
  await requireActorPermission(PERMISSIONS.organizationsManageAccess, game);
  return (await findOpenMemberConflicts(game, db, organizationId, personId, role, excludeMembershipId)).length > 0;
}

export async function deleteOrganizationMembership(game: GameSlug, membershipId: number): Promise<MembershipActionResult> {
  const { userId } = await requireActorPermission(PERMISSIONS.organizationsManageAccess, game);
  return deleteOrganizationMembershipEntry(game, membershipId, userId);
}

// --- Dashboard access (organization_access) --------------------------------
// Who can sign in to /dashboard for this organization, and with what role —
// a completely separate concept from the organization_memberships panel
// above (that one is a public credit roster, see schema/people.ts). Managed
// here from /admin (any organizationsManageAccess holder can grant/revoke,
// including 'owner') and, for non-owner roles only, from /dashboard itself
// (actions/dashboard-organizations.ts) by an org's own owner or a
// members.manage holder.

export type {
  AccessRoleSelection,
  AddAccessFieldErrors as AddOrgAccessFieldErrors,
  AddAccessResult as AddOrgAccessResult,
  AccessEntryFieldErrors as OrgAccessEntryFieldErrors,
  AccessEntryResult as OrgAccessEntryResult,
};

// An admin granting/editing access is trusted with the 'owner' role too
// (actorIsOwner: true) and never subject to assertCanModifyGrant
// (checkCanModify: false) — this isn't a per-organization actor whose own
// power could be inflated by it, unlike the /dashboard equivalent in
// actions/dashboard-organizations.ts.
export async function addOrganizationAccess(organizationId: number, userId: string | null, selection: AccessRoleSelection): Promise<AddAccessResult> {
  const actor = await requireOrganizationActor(PERMISSIONS.organizationsManageAccess, organizationId);
  return addOrganizationAccessEntry(organizationId, userId, selection, true, actor.userId);
}

export async function updateOrganizationAccessRoles(organizationId: number, accessId: number, selection: AccessRoleSelection): Promise<AccessEntryResult> {
  const actor = await requireOrganizationActor(PERMISSIONS.organizationsManageAccess, organizationId);
  return updateOrganizationAccessRolesEntry(organizationId, accessId, selection, true, false, actor.userId);
}

export async function removeOrganizationAccess(organizationId: number, accessId: number): Promise<AccessActionResult> {
  const actor = await requireOrganizationActor(PERMISSIONS.organizationsManageAccess, organizationId);
  return removeOrganizationAccessEntry(organizationId, accessId, true, false, actor.userId);
}

export type UpdateOrgDataExplorerResult = { ok: true } | { ok: false; error: "notFound" | "required" | "invalid" | "budget"; available?: number };

/** Grants or removes the Data Explorer of an organization, with its monthly questions on the platform key (0 means its own keys only). */
export async function updateOrganizationDataExplorer(
  organizationId: number,
  input: { enabled: boolean; monthlyQuota: number | null },
): Promise<UpdateOrgDataExplorerResult> {
  const { userId: actorUserId } = await requireOrganizationActor(PERMISSIONS.organizationsManageAccess, organizationId);

  const [existing] = await db
    .select({ dataExplorerEnabled: organizations.dataExplorerEnabled, dataExplorerMonthlyQuota: organizations.dataExplorerMonthlyQuota })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  if (!existing) return { ok: false, error: "notFound" };

  const enabled = input?.enabled === true;
  const quota = enabled ? input.monthlyQuota : existing.dataExplorerMonthlyQuota;
  if (quota === null || quota === undefined) return { ok: false, error: "required" };
  if (!Number.isInteger(quota) || quota < 0 || quota > MAX_REQUESTS) return { ok: false, error: "invalid" };

  // The quotas of the organizations are taken from the platform budget, they cannot exceed it.
  if (enabled && quota > 0 && platformCredentials()) {
    const [others] = await db
      .select({ value: sum(organizations.dataExplorerMonthlyQuota) })
      .from(organizations)
      .where(and(eq(organizations.dataExplorerEnabled, true), ne(organizations.id, organizationId)));
    const available = Math.max(platformMonthlyTotal() - Number(others?.value ?? 0), 0);
    if (quota > available) return { ok: false, error: "budget", available };
  }

  const values = { dataExplorerEnabled: enabled, dataExplorerMonthlyQuota: quota };
  await db.transaction(async (tx) => {
    await tx.update(organizations).set(values).where(eq(organizations.id, organizationId));
    const changes = diffChanges(existing, values);
    if (Object.keys(changes).length > 0) {
      await logActivity(
        {
          subject: "organization",
          subjectId: organizationId,
          event: "updated",
          description: `Updated Data Explorer access of organization #${organizationId}`,
          actorUserId,
          changes,
        },
        tx,
      );
    }
  });
  return { ok: true };
}
