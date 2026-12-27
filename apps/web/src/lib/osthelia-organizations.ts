/**
 * GC-Stats - osthelia-organizations
 *
 * Organizations are shared with Osthelia ID and the other apps on it: their name, socials and logos, who belongs to
 * them and the roles their members hold. GC-Stats keeps a copy of each, written from Osthelia ID's webhooks and
 * answers, and keeps the rest to itself: slug, bio, countries, tags, games, and what every role permits.
 *
 * An organization and its roles keep their GC-Stats number, with their Osthelia ID next to it.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, asc, eq, inArray, isNull, notExists, notInArray, or, sql } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import {
  dataExplorerOrgGrants,
  organizations,
  organizationAccess,
  organizationAccessRoles,
  organizationMemberRoleLinks,
  organizationRoles,
  users,
} from "@gc-stats/db";
import { ErrorCode, OstheliaError, type Organization, type OrganizationUpdate, type SocialLink } from "@osthelia/auth/server";
import { logActivity } from "@/lib/activity-log";
import { ostheliaServer } from "@/lib/osthelia";
import { receiveOrganizationLogos, sendOrganizationLogo } from "@/lib/osthelia-organization-logos";
import { ORGANIZATION_SOCIAL_KEYS, SOCIAL_HANDLE_MAX } from "@/lib/organization-profile-validation";
import { logError } from "@/lib/monitoring/log-error";

export { sendOrganizationLogo };

// Osthelia ID's limits.
export const SHARED_SLUG_MAX = 64;
export const SHARED_ROLE_NAME_MAX = 64;

const known = new Set<string>(ORGANIZATION_SOCIAL_KEYS);

/** Osthelia ID's ordered list as GC-Stats keeps socials: `{ platform: value }`. */
export function socialsCopy(socials: SocialLink[]): Record<string, string> {
  return Object.fromEntries(socials.map(({ platform, handle }) => [platform, handle]));
}

/** GC-Stats' socials as Osthelia ID's list: the profile form's platforms first, then those only other apps have. */
export function ostheliaSocials(socials: Record<string, string>): SocialLink[] {
  const platforms = [...ORGANIZATION_SOCIAL_KEYS, ...Object.keys(socials).filter((key) => !known.has(key))];
  return platforms.flatMap((platform) => {
    const handle = socials[platform];
    return handle && handle.length <= SOCIAL_HANDLE_MAX ? [{ platform, handle }] : [];
  });
}

/** The socials to save from the profile form, which doesn't edit the platforms only other apps have. */
export function mergeSocials(previous: unknown, edited: Record<string, string>): Record<string, string> {
  const others = Object.entries((previous ?? {}) as Record<string, string>).filter(([platform]) => !known.has(platform));
  return { ...Object.fromEntries(others), ...edited };
}

type SharedFields = { name: string; socials: unknown };

/** The shared fields that differ between what GC-Stats has and what an edit sets, as an Osthelia ID update. */
export function sharedFieldsUpdate(before: SharedFields, after: SharedFields): OrganizationUpdate {
  const update: OrganizationUpdate = {};
  if (before.name !== after.name) update.name = after.name;
  const socials = ostheliaSocials((after.socials ?? {}) as Record<string, string>);
  if (JSON.stringify(ostheliaSocials((before.socials ?? {}) as Record<string, string>)) !== JSON.stringify(socials)) update.socials = socials;
  return update;
}

const hasCode = (error: unknown, code: string) => error instanceof OstheliaError && error.code === code;

/**
 * Creates an organization in Osthelia ID, without an owner when none is given. Slugs are each app's own, so one taken
 * there gets a suffix instead of refusing the name here.
 */
export async function createSharedOrganization(
  input: { name: string; slug: string; socials?: SocialLink[] },
  ownerUserId: string | null,
): Promise<Organization> {
  const base = input.slug.slice(0, SHARED_SLUG_MAX - 4).replace(/-+$/, "") || "organization";
  for (let attempt = 1; ; attempt++) {
    const slug = attempt === 1 ? base : `${base}-${attempt}`;
    try {
      return await ostheliaServer.organizations.create({ ...input, slug, ...(ownerUserId && { owner_user_id: ownerUserId }) });
    } catch (error) {
      if (attempt >= 20 || !hasCode(error, ErrorCode.ORGANIZATION_SLUG_ALREADY_TAKEN)) throw error;
    }
  }
}

async function unlinkedRoles(organizationId: number) {
  return db
    .select({ id: organizationRoles.id, name: organizationRoles.name })
    .from(organizationRoles)
    .where(and(eq(organizationRoles.organizationId, organizationId), isNull(organizationRoles.ostheliaId)))
    .orderBy(asc(organizationRoles.id));
}

/** A role name within Osthelia ID's limit. Two names can be the same once cut: the second one gets a number. */
function sharedRoleName(name: string, taken: Set<string>): string {
  let candidate = name.slice(0, SHARED_ROLE_NAME_MAX).trim();
  for (let next = 2; taken.has(candidate.toLowerCase()); next++) {
    candidate = `${name.slice(0, SHARED_ROLE_NAME_MAX - String(next).length - 1).trim()} ${next}`;
  }
  taken.add(candidate.toLowerCase());
  return candidate;
}

const roleNamed = (organization: Organization, name: string) => organization.roles.find((role) => role.name.toLowerCase() === name.toLowerCase());

/** Sends the roles made before they were shared, with who holds them, then links the local rows. Safe to run again. */
async function shareRoles(organizationId: number, organization: Organization): Promise<Organization> {
  const roles = await unlinkedRoles(organizationId);
  if (roles.length === 0) return organization;

  let remote = organization;
  const remoteIds = new Map<number, string>();
  const taken = new Set<string>();
  for (const role of roles) {
    const name = sharedRoleName(role.name, taken);
    if (!roleNamed(remote, name)) remote = await ostheliaServer.organizations.createRole(remote.id, name);
    const created = roleNamed(remote, name);
    if (!created) throw new Error(`Osthelia ID has no role ${name}`);
    remoteIds.set(role.id, created.id);
  }

  const assignments = await db
    .select({ userId: organizationAccessRoles.userId, roleId: organizationAccessRoles.roleId })
    .from(organizationAccessRoles)
    .where(
      inArray(
        organizationAccessRoles.roleId,
        roles.map((role) => role.id),
      ),
    );
  for (const member of remote.members) {
    const held = assignments.filter((row) => row.userId === member.user_id).map((row) => remoteIds.get(row.roleId)!);
    if (member.role === "owner" || held.length === 0) continue;
    await ostheliaServer.organizations.setMemberRoles(remote.id, member.user_id, [...new Set([...member.role_ids, ...held])]);
  }

  await db.transaction(async (tx) => {
    for (const [id, ostheliaId] of remoteIds) await tx.update(organizationRoles).set({ ostheliaId }).where(eq(organizationRoles.id, id));
  });
  return remote;
}

// Refusals that trying again wouldn't change: the account is gone, or the member is already there.
const settledMember: string[] = [ErrorCode.USER_NOT_FOUND, ErrorCode.USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION];

/**
 * Adds to an organization just created in Osthelia ID the members GC-Stats has, with their roles. Safe to run again.
 * Osthelia ID only takes an owner as the first member: until there is one, the members wait here, and so does the
 * pending mark that keeps their access.
 */
async function shareMembers(organizationId: number, organization: Organization): Promise<void> {
  const members = await db
    .select({ userId: organizationAccess.userId, isOwner: organizationAccess.isOwner })
    .from(organizationAccess)
    .where(eq(organizationAccess.organizationId, organizationId))
    .orderBy(sql`${organizationAccess.isOwner} desc`, asc(organizationAccess.userId));
  let remote = organization;

  const held = await db
    .select({ userId: organizationAccessRoles.userId, ostheliaId: organizationRoles.ostheliaId })
    .from(organizationAccessRoles)
    .innerJoin(organizationRoles, eq(organizationRoles.id, organizationAccessRoles.roleId))
    .where(eq(organizationAccessRoles.organizationId, organizationId));

  for (const { userId, isOwner } of members) {
    const role = isOwner ? "owner" : "member";
    if (!remote.members.some((member) => member.user_id === userId)) {
      // Owners come first: none could be added, so the others wait for one.
      if (!isOwner && remote.members.length === 0) return;
      try {
        remote = await ostheliaServer.organizations.addMember(remote.id, userId, role);
      } catch (error) {
        if (!(error instanceof OstheliaError) || !settledMember.includes(error.code)) throw error;
        console.warn("[osthelia] organization #%d member %s not added: %s", organizationId, userId, error.code);
        continue;
      }
    }
    const added = remote.members.find((member) => member.user_id === userId);
    const roleIds = held.flatMap((row) => (row.userId === userId && row.ostheliaId ? [row.ostheliaId] : []));
    if (!added || added.role === "owner" || roleIds.every((id) => added.role_ids.includes(id))) continue;
    remote = await ostheliaServer.organizations.setMemberRoles(remote.id, userId, [...new Set([...added.role_ids, ...roleIds])]);
  }

  await db.update(organizations).set({ ostheliaLinkPending: false }).where(eq(organizations.id, organizationId));
}

/**
 * Finds the organization in Osthelia ID by the number it had there before IDs became UUIDs, else creates it, and
 * keeps its ID. The row is locked meanwhile, so that two calls at once don't create two.
 */
async function attach(organizationId: number): Promise<string> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ name: organizations.name, slug: organizations.slug, socials: organizations.socials, ostheliaId: organizations.ostheliaId })
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .for("update");
    if (!row) throw new Error(`Organization #${organizationId} not found`);
    if (row.ostheliaId) return row.ostheliaId;

    let remote: Organization | null = null;
    try {
      remote = await ostheliaServer.organizations.getByLegacyId(String(organizationId));
    } catch (error) {
      if (!hasCode(error, ErrorCode.ORGANIZATION_NOT_FOUND)) throw error;
    }
    const created = !remote;
    if (!remote) {
      const owners = await tx
        .select({ userId: organizationAccess.userId })
        .from(organizationAccess)
        .where(and(eq(organizationAccess.organizationId, organizationId), eq(organizationAccess.isOwner, true)))
        .orderBy(asc(organizationAccess.userId));
      const input = { name: row.name, slug: row.slug, socials: ostheliaSocials((row.socials ?? {}) as Record<string, string>) };
      // An owner whose account is gone from Osthelia ID is passed over, down to creating it without one.
      for (const { userId } of owners) {
        try {
          remote = await createSharedOrganization(input, userId);
          break;
        } catch (error) {
          if (!hasCode(error, ErrorCode.USER_NOT_FOUND)) throw error;
        }
      }
      remote ??= await createSharedOrganization(input, null);
    }
    await tx.update(organizations).set({ ostheliaId: remote.id, ostheliaLinkPending: created }).where(eq(organizations.id, organizationId));
    return remote.id;
  });
}

async function linkState(organizationId: number) {
  const [row] = await db
    .select({ ostheliaId: organizations.ostheliaId, pending: organizations.ostheliaLinkPending, deletedAt: organizations.ostheliaDeletedAt })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  return row;
}

const deletedThere = () => new OstheliaError(404, ErrorCode.ORGANIZATION_NOT_FOUND);

/**
 * Links an organization to Osthelia ID and answers it as it is there, after sending the roles and members not shared
 * yet. One deleted there is never linked again.
 */
export async function linkOrganization(organizationId: number): Promise<Organization> {
  const state = await linkState(organizationId);
  if (!state) throw new Error(`Organization #${organizationId} not found`);
  if (state.deletedAt) throw deletedThere();
  const ostheliaId = state.ostheliaId ?? (await attach(organizationId));

  let remote: Organization;
  try {
    remote = await ostheliaServer.organizations.get(ostheliaId);
  } catch (error) {
    // Deleted there, and the webhook never arrived.
    if (hasCode(error, ErrorCode.ORGANIZATION_NOT_FOUND)) await clearDeletedOrganization(ostheliaId);
    throw error;
  }
  remote = await shareRoles(organizationId, remote);
  if ((await linkState(organizationId))?.pending) await shareMembers(organizationId, remote);

  const readAt = new Date().toISOString();
  const current = await ostheliaServer.organizations.get(ostheliaId);
  await syncOrganizationCopy(current, readAt);
  return current;
}

/** The Osthelia ID of an organization, linking it first when it or one of its roles isn't yet. */
export async function linkedOrganizationId(organizationId: number): Promise<string> {
  const state = await linkState(organizationId);
  if (state?.deletedAt) throw deletedThere();
  if (state?.ostheliaId && !state.pending && (await unlinkedRoles(organizationId)).length === 0) return state.ostheliaId;
  return (await linkOrganization(organizationId)).id;
}

/**
 * Sends an edit of the shared fields to Osthelia ID before GC-Stats saves it, so the next webhook doesn't undo it.
 * Errors are thrown.
 */
export async function sendSharedFields(organizationId: number, before: SharedFields, after: SharedFields): Promise<void> {
  const update = sharedFieldsUpdate(before, after);
  // One deleted there is only edited here.
  if (Object.keys(update).length === 0 || (await linkState(organizationId))?.deletedAt) return;
  await ostheliaServer.organizations.update(await linkedOrganizationId(organizationId), update);
}

/**
 * Removes an organization from GC-Stats in Osthelia ID, which deletes it there when no other app has it. One it
 * doesn't know has nothing to remove.
 */
export async function removeSharedOrganization(organizationId: number): Promise<void> {
  const [row] = await db.select({ ostheliaId: organizations.ostheliaId }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  try {
    const id = row?.ostheliaId ?? (await ostheliaServer.organizations.getByLegacyId(String(organizationId))).id;
    await ostheliaServer.organizations.remove(id);
  } catch (error) {
    if (!hasCode(error, ErrorCode.ORGANIZATION_NOT_FOUND)) throw error;
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** The local organization a snapshot is about, unless it was deleted in Osthelia ID. */
async function copyOf(tx: Tx, organization: Organization) {
  const legacyId = Number(organization.legacy_id);
  const [row] = await tx
    .select({ id: organizations.id, socials: organizations.socials, pending: organizations.ostheliaLinkPending })
    .from(organizations)
    .where(
      and(
        isNull(organizations.ostheliaDeletedAt),
        or(
          eq(organizations.ostheliaId, organization.id),
          Number.isSafeInteger(legacyId) && legacyId > 0 ? and(eq(organizations.id, legacyId), isNull(organizations.ostheliaId)) : undefined,
        ),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** Links saved before the form had Osthelia ID's limit can't be sent there: they stay here. */
function keptSocials(local: unknown): Record<string, string> {
  return Object.fromEntries(Object.entries((local ?? {}) as Record<string, string>).filter(([, handle]) => handle.length > SOCIAL_HANDLE_MAX));
}

/**
 * Mirrors the shared roles and who holds them. Skipped while the organization has roles of its own still to send:
 * the snapshot doesn't know them, so applying it would drop who holds them. With `keepHolders`, only the roles are
 * mirrored: the members are still being sent, so who holds what is only known here.
 */
async function syncRoles(tx: Tx, organizationId: number, organization: Organization, memberIds: Set<string>, keepHolders: boolean): Promise<void> {
  const local = await tx
    .select({ id: organizationRoles.id, name: organizationRoles.name, ostheliaId: organizationRoles.ostheliaId })
    .from(organizationRoles)
    .where(eq(organizationRoles.organizationId, organizationId));
  if (local.some((role) => !role.ostheliaId)) return;

  const remote = new Map(organization.roles.map((role) => [role.id, role.name]));
  const gone = local.filter((role) => !remote.has(role.ostheliaId!)).map((role) => role.id);
  if (gone.length > 0) {
    await tx.delete(organizationMemberRoleLinks).where(inArray(organizationMemberRoleLinks.permissionRoleId, gone));
    await tx.delete(dataExplorerOrgGrants).where(inArray(dataExplorerOrgGrants.roleId, gone));
    await tx.delete(organizationRoles).where(inArray(organizationRoles.id, gone));
  }

  const renamed = local.filter((role) => remote.has(role.ostheliaId!) && remote.get(role.ostheliaId!) !== role.name);
  // Two roles can have swapped names: each is moved out of the way first.
  for (const role of renamed)
    await tx
      .update(organizationRoles)
      .set({ name: `renaming:${role.ostheliaId}` })
      .where(eq(organizationRoles.id, role.id));
  for (const role of renamed)
    await tx
      .update(organizationRoles)
      .set({ name: remote.get(role.ostheliaId!)! })
      .where(eq(organizationRoles.id, role.id));

  const localIds = new Map(local.map((role) => [role.ostheliaId!, role.id]));
  const added = organization.roles.filter((role) => !localIds.has(role.id));
  if (added.length > 0) {
    const rows = await tx
      .insert(organizationRoles)
      .values(added.map((role) => ({ organizationId, name: role.name, ostheliaId: role.id })))
      .returning({ id: organizationRoles.id, ostheliaId: organizationRoles.ostheliaId });
    for (const row of rows) localIds.set(row.ostheliaId!, row.id);
  }

  if (keepHolders) return;
  await tx.delete(organizationAccessRoles).where(eq(organizationAccessRoles.organizationId, organizationId));
  const held = organization.members
    .filter((member) => member.role !== "owner" && memberIds.has(member.user_id))
    .flatMap((member) => member.role_ids.map((roleId) => ({ organizationId, userId: member.user_id, roleId: localIds.get(roleId)! })))
    .filter((row) => row.roleId !== undefined);
  if (held.length > 0) await tx.insert(organizationAccessRoles).values(held);
}

/**
 * Applies an organization snapshot (webhooks and answers of Osthelia ID) to the local copy. One GC-Stats doesn't have
 * is left alone: organizations are only added here by GC-Stats itself. Each snapshot holds every member and role, so
 * both copies are replaced as a whole. Members without a GC-Stats account yet are left out, and get their access at
 * their first sign in.
 *
 * While the members GC-Stats has are still being sent (see shareMembers), those of the snapshot are only added.
 *
 * `readAt` is when the snapshot was asked from Osthelia ID: one older than the last one applied is skipped. An answer
 * to GC-Stats' own change needs none, it is the latest.
 */
export async function syncOrganizationCopy(organization: Organization, readAt = new Date().toISOString()): Promise<void> {
  const applied = await db.transaction(async (tx) => {
    const copy = await copyOf(tx, organization);
    if (!copy) return null;
    const organizationId = copy.id;

    // The update locks the row, so snapshots of one organization are applied one at a time.
    const [row] = await tx
      .update(organizations)
      .set({
        ostheliaId: organization.id,
        name: organization.name,
        socials: { ...keptSocials(copy.socials), ...socialsCopy(organization.socials) },
        ostheliaSyncedAt: readAt,
      })
      .where(
        and(
          eq(organizations.id, organizationId),
          sql`(${organizations.ostheliaSyncedAt} IS NULL OR ${organizations.ostheliaSyncedAt} <= ${readAt}::timestamptz)`,
        ),
      )
      .returning({ id: organizations.id });
    // No row: GC-Stats already applied a newer snapshot.
    if (!row) return null;

    const ids = organization.members.map((m) => m.user_id);
    const accounts = ids.length === 0 ? [] : await tx.select({ id: users.id }).from(users).where(inArray(users.id, ids));
    const memberIds = new Set(accounts.map((u) => u.id));
    const members = organization.members.filter((m) => memberIds.has(m.user_id));

    if (!copy.pending) {
      await tx.delete(organizationAccess).where(
        and(
          eq(organizationAccess.organizationId, organizationId),
          members.length === 0
            ? undefined
            : notInArray(
                organizationAccess.userId,
                members.map((m) => m.user_id),
              ),
        ),
      );
    }
    if (members.length > 0) {
      await tx
        .insert(organizationAccess)
        .values(members.map((m) => ({ organizationId, userId: m.user_id, isOwner: m.role === "owner" })))
        .onConflictDoUpdate({
          target: [organizationAccess.userId, organizationAccess.organizationId],
          set: { isOwner: sql`excluded.is_owner` },
        });
      const owners = members.filter((m) => m.role === "owner").map((m) => m.user_id);
      if (owners.length > 0) {
        await tx
          .delete(organizationAccessRoles)
          .where(and(eq(organizationAccessRoles.organizationId, organizationId), inArray(organizationAccessRoles.userId, owners)));
      }
    }

    await syncRoles(tx, organizationId, organization, memberIds, !!copy.pending);
    return organizationId;
  });

  // Outside the transaction: it downloads files.
  if (applied !== null) await receiveOrganizationLogos(applied, organization);
}

/**
 * Reads an organization again and applies it: for webhooks, whose own snapshot can be late and miss what was done
 * since. One that is gone is left to `organization.deleted`.
 */
export async function refreshOrganization(ostheliaId: string): Promise<void> {
  const readAt = new Date().toISOString();
  let organization: Organization;
  try {
    organization = await ostheliaServer.organizations.get(ostheliaId);
  } catch (error) {
    if (hasCode(error, ErrorCode.ORGANIZATION_NOT_FOUND)) return;
    throw error;
  }
  await syncOrganizationCopy(organization, readAt);
}

/**
 * The organization is gone from Osthelia ID: it stays on GC-Stats as a public page, but nobody manages it as a member
 * any more. Profile, games, roles, rosters and credits are kept, and site admins can still edit them.
 */
export async function clearDeletedOrganization(ostheliaId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: organizations.id, name: organizations.name })
      .from(organizations)
      .where(and(eq(organizations.ostheliaId, ostheliaId), isNull(organizations.ostheliaDeletedAt)))
      .limit(1);
    if (!row) return;
    await tx
      .update(organizations)
      .set({ ostheliaDeletedAt: new Date().toISOString(), ostheliaLinkPending: false, dataExplorerEnabled: false })
      .where(eq(organizations.id, row.id));
    await tx.delete(organizationAccessRoles).where(eq(organizationAccessRoles.organizationId, row.id));
    await tx.delete(organizationAccess).where(eq(organizationAccess.organizationId, row.id));
    await logActivity(
      {
        subject: "organization",
        subjectId: row.id,
        event: "updated",
        description: `Organization #${row.id} (${row.name}) was deleted in Osthelia ID: its page stays, member management is closed`,
        actorUserId: null,
        properties: { section: "access", deletedInOsthelia: true },
      },
      tx,
    );
  });
}

/**
 * Gives an account the access its organizations already give it and GC-Stats doesn't have yet: a first visit, or a
 * membership whose webhook or earlier sync failed. Failures are logged and tried again at the next call.
 */
export async function syncMemberships(userId: string, memberships: { id: string }[]): Promise<void> {
  if (memberships.length === 0) return;
  const missing = await db
    .select({ ostheliaId: organizations.ostheliaId })
    .from(organizations)
    .where(
      and(
        isNull(organizations.ostheliaDeletedAt),
        inArray(
          organizations.ostheliaId,
          memberships.map(({ id }) => id),
        ),
        notExists(
          db
            .select({ id: organizationAccess.id })
            .from(organizationAccess)
            .where(and(eq(organizationAccess.organizationId, organizations.id), eq(organizationAccess.userId, userId))),
        ),
      ),
    );
  for (const { ostheliaId } of missing) {
    try {
      await refreshOrganization(ostheliaId!);
    } catch (error) {
      logError("[osthelia] organization %s not synced for a member", ostheliaId, error);
    }
  }
}
