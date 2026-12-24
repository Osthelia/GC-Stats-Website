/**
 * GC-Stats - osthelia-organizations
 *
 * Organizations are shared with Osthelia ID: it owns their name, slug, bio, socials and logo, and who belongs to
 * them (owner or member). GC-Stats keeps a copy of both, written from Osthelia ID's webhooks: the identity on
 * `organizations`, the membership on `organization_access`. Roles, permissions and the permission ceiling stay here.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { organizations, organizationAccess, organizationAccessRoles, users } from "@gc-stats/db";
import { ErrorCode, OstheliaError, type Organization, type OrganizationUpdate, type SocialLink } from "@osthelia/auth/server";
import { logActivity } from "@/lib/activity-log";
import { getEntityLogos, themedLogoUrls } from "@/lib/admin-logos";
import { ostheliaServer } from "@/lib/osthelia";
import { ORGANIZATION_SOCIAL_KEYS } from "@/lib/organization-profile-validation";

/** Osthelia ID's ordered list as GC-Stats keeps socials: `{ platform: value }`. */
export function socialsCopy(socials: SocialLink[]): Record<string, string> {
  return Object.fromEntries(socials.map(({ platform, handle }) => [platform, handle]));
}

/** GC-Stats' socials as Osthelia ID's list, in the order the profile form shows them. */
export function ostheliaSocials(socials: Record<string, string>): SocialLink[] {
  return ORGANIZATION_SOCIAL_KEYS.filter((key) => socials[key]).map((key) => ({ platform: key, handle: socials[key] as string }));
}

type SharedFields = { name: string; slug: string; bio: string | null; socials: unknown };

/** The shared fields that differ between what GC-Stats has and what an edit sets, as an Osthelia ID update. */
export function sharedFieldsUpdate(before: SharedFields, after: SharedFields): OrganizationUpdate {
  const update: OrganizationUpdate = {};
  if (before.name !== after.name) update.name = after.name;
  if (before.slug !== after.slug) update.slug = after.slug;
  if ((before.bio ?? null) !== (after.bio ?? null)) update.bio = after.bio;
  const socials = ostheliaSocials((after.socials ?? {}) as Record<string, string>);
  if (JSON.stringify(ostheliaSocials((before.socials ?? {}) as Record<string, string>)) !== JSON.stringify(socials)) update.socials = socials;
  return update;
}

/**
 * Sends an edit of the shared fields to Osthelia ID before GC-Stats saves it, so the next webhook doesn't undo it.
 * Answers "slugTaken" when another organization there has the slug; other errors are thrown.
 */
export async function sendSharedFields(organizationId: number, before: SharedFields, after: SharedFields): Promise<"slugTaken" | null> {
  const update = sharedFieldsUpdate(before, after);
  if (Object.keys(update).length === 0) return null;
  try {
    await ostheliaServer.organizations.update(String(organizationId), update);
    return null;
  } catch (error) {
    if (error instanceof OstheliaError && error.code === ErrorCode.ORGANIZATION_SLUG_ALREADY_TAKEN) return "slugTaken";
    throw error;
  }
}

/**
 * After an organization logo change: sends the logo shown on the dark theme to Osthelia ID, or clears it when there
 * is none left. The logo is saved here already, so a failure is logged rather than reported to whoever changed it.
 */
export async function sendOrganizationLogo(organizationId: number): Promise<void> {
  const logo = themedLogoUrls(await getEntityLogos("organization", organizationId), "organization").dark;
  try {
    await ostheliaServer.organizations.update(String(organizationId), { logo });
  } catch (error) {
    console.error("[osthelia] organization #%d logo not sent", organizationId, error);
  }
}

function localId(id: string): number {
  const organizationId = Number(id);
  if (!Number.isSafeInteger(organizationId)) throw new Error(`Unexpected organization ID ${id}`);
  return organizationId;
}

/**
 * Webhooks with an organization snapshot (created, updated, member added, removed or role changed): refreshes the
 * copy of the organization. One GC-Stats doesn't have yet (made on another site) is added dormant, with the same ID:
 * no games, so no listing, and an empty permission ceiling. Each snapshot holds every member, so the membership copy
 * is replaced as a whole: members that left lose their access here, and their roles with it. An owner holds no
 * roles. Members without a GC-Stats account yet are left out.
 *
 * `eventTime` is when the webhook's event happened: a snapshot older than the last one applied is skipped (one
 * from the same time is applied). Without it (an answer to GC-Stats' own call, or an event that doesn't say) the
 * snapshot is applied and the last applied time stays.
 */
export async function syncOrganizationCopy(organization: Organization, eventTime?: string): Promise<void> {
  const organizationId = localId(organization.id);
  const occurredAt = typeof eventTime === "string" && !Number.isNaN(Date.parse(eventTime)) ? eventTime : undefined;
  const shared = {
    name: organization.name,
    slug: organization.slug,
    bio: organization.bio,
    socials: socialsCopy(organization.socials),
    ...(occurredAt !== undefined && { ostheliaSyncedAt: occurredAt }),
  };

  await db.transaction(async (tx) => {
    // The upsert locks the row, so snapshots of one organization are applied one at a time.
    const [row] = await tx
      .insert(organizations)
      .values({ id: organizationId, ...shared, games: [], tags: [], maxPermissions: [] })
      .onConflictDoUpdate({
        target: organizations.id,
        set: shared,
        ...(occurredAt !== undefined && {
          setWhere: sql`${organizations.ostheliaSyncedAt} IS NULL OR ${organizations.ostheliaSyncedAt} <= ${occurredAt}::timestamptz`,
        }),
      })
      // xmax is 0 only on a row this statement inserted.
      .returning({ inserted: sql<boolean>`xmax = 0` });
    // No row: GC-Stats already applied a newer snapshot.
    if (!row) return;
    if (row.inserted) {
      await logActivity(
        {
          subject: "organization",
          subjectId: organizationId,
          event: "created",
          description: `Added organization #${organizationId} (${organization.name}) from Osthelia ID, without games or permissions`,
          actorUserId: null,
        },
        tx,
      );
    }

    const memberIds = organization.members.map((m) => m.user_id);
    const known = memberIds.length === 0 ? [] : await tx.select({ id: users.id }).from(users).where(inArray(users.id, memberIds));
    const knownIds = new Set(known.map((u) => u.id));
    const members = organization.members.filter((m) => knownIds.has(m.user_id));

    await tx.delete(organizationAccess).where(
      members.length === 0
        ? eq(organizationAccess.organizationId, organizationId)
        : and(
            eq(organizationAccess.organizationId, organizationId),
            notInArray(
              organizationAccess.userId,
              members.map((m) => m.user_id),
            ),
          ),
    );
    if (members.length === 0) return;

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
  });
}

/**
 * Webhook `organization.deleted`: nobody belongs to the organization any more, so its dashboard access and roles go.
 * Everything else (profile, games, rosters, credits) stays for an admin to decide; the activity log says so.
 */
export async function clearDeletedOrganization(id: string): Promise<void> {
  const organizationId = localId(id);
  await db.transaction(async (tx) => {
    const [row] = await tx.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
    if (!row) return;
    // Roles go with the access rows (foreign key, on delete cascade).
    await tx.delete(organizationAccess).where(eq(organizationAccess.organizationId, organizationId));
    await logActivity(
      {
        subject: "organization",
        subjectId: organizationId,
        event: "updated",
        description: `Organization #${organizationId} (${row.name}) was deleted in Osthelia ID: dashboard access removed, the rest is kept for an admin to review`,
        actorUserId: null,
        properties: { section: "access", deletedInOsthelia: true },
      },
      tx,
    );
  });
}
