/**
 * GC-Stats - organization-membership-service
 *
 * Add/update/delete organization_memberships (the public roster), including
 * closing overlapping open periods for the same person/org/role and
 * auto-granting dashboard access when the org owner opted a role into it.
 * Shared by admin and /dashboard callers.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, ne, sql } from "drizzle-orm";
import { db, adminDb } from "@gc-stats/db/client";
import { organizations, organizationAccess, organizationAccessRoles, organizationMemberRoleLinks, gameTables } from "@gc-stats/db";
import { closeRange, isRangeOrderInvalid, openRangeFrom } from "@/lib/daterange";
import { ORGANIZATION_MEMBER_ROLES } from "@/lib/organization-roles";
import { logActivity, diffChanges, type ActivityChanges } from "@/lib/activity-log";
import { ensureGameProfile, personExists } from "@/lib/person-service";
import type { GameSlug } from "@gc-stats/db/game";

type Db = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Opt-in bridge from the "visual" roster (organization_memberships) to real
 * /dashboard access (organization_access) — see organization_member_role_links'
 * own schema comment. No-op unless the organization's owner explicitly linked
 * this exact role, the person has a linked account, and that account doesn't
 * already have access here (never overwrites/escalates an existing grant).
 */
export async function autoGrantAccessForMemberRole(game: GameSlug, tx: Db, organizationId: number, personId: number, role: string): Promise<void> {
  const { people } = gameTables(game);
  const [link] = await tx
    .select({ permissionRoleId: organizationMemberRoleLinks.permissionRoleId })
    .from(organizationMemberRoleLinks)
    .where(and(eq(organizationMemberRoleLinks.organizationId, organizationId), eq(organizationMemberRoleLinks.memberRole, role)))
    .limit(1);
  if (!link) return;

  const [person] = await tx.select({ userId: people.userId }).from(people).where(eq(people.id, personId)).limit(1);
  if (!person?.userId) return;

  const [existingAccess] = await tx
    .select({ id: organizationAccess.id })
    .from(organizationAccess)
    .where(and(eq(organizationAccess.userId, person.userId), eq(organizationAccess.organizationId, organizationId)))
    .limit(1);
  if (existingAccess) return;

  const isOwner = link.permissionRoleId === null;
  const [created] = await tx.insert(organizationAccess).values({ userId: person.userId, organizationId, isOwner }).returning({ id: organizationAccess.id });
  if (!isOwner && created) {
    await tx.insert(organizationAccessRoles).values({ accessId: created.id, roleId: link.permissionRoleId as number });
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Open entries of the same (person, organization, role) triple: they can not stay open next to a new ongoing one. */
export async function findOpenMemberConflicts(game: GameSlug, tx: Db, organizationId: number, personId: number, role: string, excludeMembershipId?: number) {
  const { organizationMemberships } = gameTables(game);
  return tx
    .select({ id: organizationMemberships.id, period: organizationMemberships.period })
    .from(organizationMemberships)
    .where(
      and(
        eq(organizationMemberships.personId, personId),
        eq(organizationMemberships.organizationId, organizationId),
        eq(organizationMemberships.role, role),
        sql`${organizationMemberships.period} @> CURRENT_DATE`,
        excludeMembershipId === undefined ? undefined : ne(organizationMemberships.id, excludeMembershipId),
      ),
    );
}

export type AddMemberField = "person" | "role" | "from" | "until";
export type AddMemberFieldErrors = Partial<Record<AddMemberField, string>>;
export type AddMemberResult = { ok: true } | { ok: false; fieldErrors: AddMemberFieldErrors };

export type MemberEntryField = "role" | "from" | "until";
export type MemberEntryFieldErrors = Partial<Record<MemberEntryField, string>>;
export type MemberEntryResult = { ok: true } | { ok: false; fieldErrors: MemberEntryFieldErrors };

export type MembershipActionResult = { ok: true } | { ok: false; error: string };

type MemberLogInput = {
  game: GameSlug;
  organizationId: number;
  personId: number;
  role: string;
  actorUserId: string;
  action: "Added" | "Updated" | "Removed";
  changes?: ActivityChanges;
};

/** An organization roster edit is logged on the organization, and on the player so both histories show it. */
async function logMemberChange(tx: Db, input: MemberLogInput): Promise<void> {
  const { game, organizationId, personId, role, actorUserId, action, changes } = input;
  const description = `${action} roster entry (${role}) of player #${personId} on organization #${organizationId}`;
  const properties = { section: "members", organizationId, personId, role };
  await logActivity({ subject: "organization", subjectId: organizationId, event: "updated", description, actorUserId, changes, properties }, tx);
  await logActivity({ game, subject: "player", subjectId: personId, event: "updated", description, actorUserId, changes, properties }, tx);
}

function validateEntryFields(role: string, from: string, until: string): Partial<Record<"role" | "from" | "until", string>> {
  const fieldErrors: Partial<Record<"role" | "from" | "until", string>> = {};
  if (!(ORGANIZATION_MEMBER_ROLES as readonly string[]).includes(role)) fieldErrors.role = "invalidRole";
  if (!DATE_RE.test(from)) fieldErrors.from = "invalidDate";
  if (until && !DATE_RE.test(until)) fieldErrors.until = "invalidDate";
  if (!fieldErrors.from && !fieldErrors.until && isRangeOrderInvalid(from, until)) fieldErrors.until = "beforeStart";
  return fieldErrors;
}

/**
 * Shared by admin (actions/admin-organizations.ts, no scoping — an admin can
 * touch any organization) and /dashboard (actions/dashboard-organizations.ts,
 * always passes its own organizationId as the scope) — the two callers only
 * differ in which permission they require before reaching this, see
 * requireActorPermission vs requireDashboardOrgActorPermission at each call
 * site.
 */
export async function addOrganizationMemberEntry(
  game: GameSlug,
  organizationId: number,
  personId: number | null,
  role: string,
  from: string,
  until: string,
  actorUserId: string,
  /** The caller confirmed that the open entry of the same role gets closed. Without it, an open entry makes the save fail. */
  confirmClose = false,
): Promise<AddMemberResult> {
  const { organizationMemberships } = gameTables(game);
  const fieldErrors: AddMemberFieldErrors = { ...validateEntryFields(role, from, until) };
  if (!personId) fieldErrors.person = "required";

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  if (!(await personExists(db, personId as number))) return { ok: false, fieldErrors: { person: "personNotFound" } };

  const [organization] = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  if (!organization) return { ok: false, fieldErrors: { person: "organizationNotFound" } };

  const period = until ? `[${from},${until})` : openRangeFrom(from);
  const isOngoing = !until;

  if (isOngoing && !confirmClose && (await findOpenMemberConflicts(game, db, organizationId, personId as number, role)).length > 0) {
    return { ok: false, fieldErrors: { role: "openConflict" } };
  }

  await db.transaction(async (tx) => {
    await ensureGameProfile(tx, game, personId as number);
    // A person can't hold the same role on the same organization twice at
    // once (mirrors the EXCLUDE USING gist(person_id, organization_id, role,
    // period) constraint): the caller confirmed closing whatever else is open
    // for this (person, org, role) triple before opening a new ongoing one.
    if (isOngoing) {
      const openElsewhere = await findOpenMemberConflicts(game, tx, organizationId, personId as number, role);
      for (const row of openElsewhere) {
        await tx
          .update(organizationMemberships)
          .set({ period: closeRange(row.period, from) })
          .where(eq(organizationMemberships.id, row.id));
      }
    }

    await tx.insert(organizationMemberships).values({ personId: personId as number, organizationId, role, period });
    if (isOngoing) await autoGrantAccessForMemberRole(game, tx, organizationId, personId as number, role);
    await logMemberChange(tx, { game, organizationId, personId: personId as number, role, actorUserId, action: "Added" });
  });

  return { ok: true };
}

/** `expectedOrganizationId` scopes the lookup for /dashboard callers (a caller only allowed to manage one organization must not be able to touch another org's membership by guessing an id) — admin omits it. */
export async function updateOrganizationMemberEntry(
  game: GameSlug,
  membershipId: number,
  role: string,
  from: string,
  until: string,
  actorUserId: string,
  expectedOrganizationId?: number,
  /** The caller confirmed that the open entry of the same role gets closed. Without it, an open entry makes the save fail. */
  confirmClose = false,
): Promise<MemberEntryResult> {
  const { organizationMemberships } = gameTables(game);
  const fieldErrors: MemberEntryFieldErrors = validateEntryFields(role, from, until);
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const [membership] = await db.select().from(organizationMemberships).where(eq(organizationMemberships.id, membershipId)).limit(1);
  if (!membership || (expectedOrganizationId !== undefined && membership.organizationId !== expectedOrganizationId)) {
    return { ok: false, fieldErrors: { role: "notFound" } };
  }

  const period = until ? `[${from},${until})` : openRangeFrom(from);
  const isOngoing = !until;

  if (isOngoing && !confirmClose && (await findOpenMemberConflicts(game, db, membership.organizationId, membership.personId, role, membershipId)).length > 0) {
    return { ok: false, fieldErrors: { role: "openConflict" } };
  }

  await db.transaction(async (tx) => {
    if (isOngoing) {
      const openElsewhere = await findOpenMemberConflicts(game, tx, membership.organizationId, membership.personId, role, membershipId);
      for (const row of openElsewhere) {
        await tx
          .update(organizationMemberships)
          .set({ period: closeRange(row.period, from) })
          .where(eq(organizationMemberships.id, row.id));
      }
    }

    await tx.update(organizationMemberships).set({ role, period }).where(eq(organizationMemberships.id, membershipId));
    if (isOngoing) await autoGrantAccessForMemberRole(game, tx, membership.organizationId, membership.personId, role);
    await logMemberChange(tx, {
      game,
      organizationId: membership.organizationId,
      personId: membership.personId,
      role,
      actorUserId,
      action: "Updated",
      changes: diffChanges(membership, { role, period }),
    });
  });

  return { ok: true };
}

export async function deleteOrganizationMembershipEntry(
  game: GameSlug,
  membershipId: number,
  actorUserId: string,
  expectedOrganizationId?: number,
): Promise<MembershipActionResult> {
  const { organizationMemberships } = gameTables(game);
  const [membership] = await db
    .select({ organizationId: organizationMemberships.organizationId, personId: organizationMemberships.personId, role: organizationMemberships.role })
    .from(organizationMemberships)
    .where(eq(organizationMemberships.id, membershipId))
    .limit(1);
  if (!membership || (expectedOrganizationId !== undefined && membership.organizationId !== expectedOrganizationId)) {
    return { ok: false, error: "notFound" };
  }

  await db.transaction(async (tx) => {
    await tx.delete(organizationMemberships).where(eq(organizationMemberships.id, membershipId));
    await logMemberChange(tx, { game, ...membership, actorUserId, action: "Removed" });
  });
  return { ok: true };
}

/** Plain helper, not a server action: exporting it from a "use server" file made it a public endpoint. */
export async function isPersonOrganizationMember(game: GameSlug, organizationId: number, personId: number): Promise<boolean> {
  const { organizationMemberships } = gameTables(game);
  const [row] = await adminDb
    .select({ id: organizationMemberships.id })
    .from(organizationMemberships)
    .where(and(eq(organizationMemberships.organizationId, organizationId), eq(organizationMemberships.personId, personId)))
    .limit(1);
  return !!row;
}
