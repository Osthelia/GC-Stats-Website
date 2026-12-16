/**
 * GC-Stats - admin-logos
 *
 * Admin server actions for team/organization/player logo uploads and
 * history. Mirrors V1's dated logo history semantics: uploading opens a new
 * "current" period (closing whatever was previously open) or inserts a
 * historical entry when an "until" date is given.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { logos, organizations, PERMISSIONS, gameTables } from "@gc-stats/db";
import { tryStoreLogoPair, tryReplaceLogoFiles, deleteLogoFiles, validateImageBuffer, MAX_IMAGE_BYTES } from "@gc-stats/storage";
import { requireActorPermission } from "@/lib/rbac";
import { closeRange, isRangeOrderInvalid, rangeLower, rangeUpper, utcDayBound, utcDayPeriod } from "@/lib/daterange";
import { logoGameClause, logoGameOf, type LogoEntityType } from "@/lib/admin-logos";
import { logActivity, type ActivityLogClient, type ActivitySubject } from "@/lib/activity-log";
import type { GameSlug } from "@gc-stats/db/game";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const THEMES = ["light", "dark"] as const;

// Re-checked here, not just relied on from the /admin layout guard — server
// actions are reachable directly (as their own POST endpoint) regardless of
// which page rendered the form that calls them.
function permissionFor(entityType: LogoEntityType): string {
  if (entityType === "team") return PERMISSIONS.teamsEdit;
  if (entityType === "organization") return PERMISSIONS.organizationsEdit;
  if (entityType === "tournament") return PERMISSIONS.tournamentsManage;
  if (entityType === "point-type") return PERMISSIONS.pointTypesManage;
  return PERMISSIONS.playersEdit;
}

/** Logo edits are logged on the entity that owns the logo (news authors are not tracked). */
async function logLogoChange(
  client: ActivityLogClient,
  game: GameSlug,
  entityType: LogoEntityType,
  entityId: number,
  actorUserId: string,
  action: "Added" | "Updated" | "Deleted",
  logoId: string,
): Promise<void> {
  const subject: ActivitySubject | null =
    entityType === "team"
      ? "team"
      : entityType === "person"
        ? "player"
        : entityType === "organization"
          ? "organization"
          : entityType === "tournament"
            ? "tournament"
            : null;
  if (!subject) return;
  await logActivity(
    {
      game,
      subject,
      subjectId: entityId,
      event: "updated",
      description: `${action} logo of ${subject} #${entityId}`,
      actorUserId,
      properties: { section: "logo", logoId },
    },
    client,
  );
}

async function entityExists(game: GameSlug, entityType: LogoEntityType, entityId: number): Promise<boolean> {
  const { people, teams, tournaments, pointTypes } = gameTables(game);
  if (entityType === "team") return (await db.select({ id: teams.id }).from(teams).where(eq(teams.id, entityId)).limit(1)).length > 0;
  if (entityType === "organization")
    return (await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, entityId)).limit(1)).length > 0;
  if (entityType === "point-type") return (await db.select({ id: pointTypes.id }).from(pointTypes).where(eq(pointTypes.id, entityId)).limit(1)).length > 0;
  if (entityType === "tournament") return (await db.select({ id: tournaments.id }).from(tournaments).where(eq(tournaments.id, entityId)).limit(1)).length > 0;
  return (await db.select({ id: people.id }).from(people).where(eq(people.id, entityId)).limit(1)).length > 0;
}

/** Dates of the entry a new period collides with, null for an unbounded side. */
export type LogoConflict = { since: string | null; until: string | null };

/**
 * Where a period fits in the history of an entity+theme, checked before anything is stored or written:
 * `toClose` lists the current logos an ongoing period takes over from, `toReplace` the ongoing logos starting
 * the same day (only with `replaceSameStart`), `conflict` is the first entry it would still overlap (the `logos_no_overlap` constraint would reject the write).
 */
async function planLogoPeriod(
  game: GameSlug,
  entityType: LogoEntityType,
  entityId: number,
  theme: string | null,
  from: string,
  until: string,
  { excludeId, replaceSameStart = false }: { excludeId?: string; replaceSameStart?: boolean } = {},
): Promise<{ toClose: { id: string; period: string }[]; toReplace: { id: string }[]; conflict: LogoConflict | null }> {
  const takesOver =
    !until && from
      ? sql<boolean>`${logos.period} @> CURRENT_TIMESTAMP AND (lower_inf(${logos.period}) OR lower(${logos.period}) < ${utcDayBound(from)}::timestamptz)`
      : sql<boolean>`false`;

  const replaces =
    replaceSameStart && !until && from
      ? sql<boolean>`upper_inf(${logos.period}) AND lower(${logos.period}) IS NOT DISTINCT FROM ${utcDayBound(from)}::timestamptz`
      : sql<boolean>`false`;

  const overlapping = await db
    .select({ id: logos.id, period: logos.period, takesOver, replaces })
    .from(logos)
    .where(
      and(
        eq(logos.entityType, entityType),
        logoGameClause(entityType, game),
        eq(logos.entityId, entityId),
        theme ? eq(logos.theme, theme) : isNull(logos.theme),
        excludeId ? ne(logos.id, excludeId) : undefined,
        sql`${logos.period} && ${utcDayPeriod(from, until)}::tstzrange`,
      ),
    );

  const blocking = overlapping.find((row) => !row.takesOver && !row.replaces);
  return {
    toClose: overlapping.filter((row) => row.takesOver),
    toReplace: overlapping.filter((row) => row.replaces),
    conflict: blocking ? { since: rangeLower(blocking.period)?.slice(0, 10) ?? null, until: rangeUpper(blocking.period)?.slice(0, 10) ?? null } : null,
  };
}

export type UploadLogoField = "file" | "theme" | "from" | "until";
export type UploadLogoFieldErrors = Partial<Record<UploadLogoField, string>>;
export type UploadLogoResult = { ok: true } | { ok: false; fieldErrors: UploadLogoFieldErrors; conflict?: LogoConflict };

/**
 * Mirrors V1's LogoUploadService::storeLogoPair + HasLogo history semantics
 * (acceptWithHistory): stores a fresh full+thumbnail WebP pair under a new
 * uuid, then either opens a new "current" period (closing whatever was
 * previously open for the same entity+theme) or inserts a dated historical
 * entry when `until` is given. An empty `from` means "since forever". An
 * ongoing upload starting the same day as the current logo replaces it, any
 * other overlap is refused.
 */
export async function uploadEntityLogo(game: GameSlug, entityType: LogoEntityType, entityId: number, formData: FormData): Promise<UploadLogoResult> {
  const { userId: actorUserId } = await requireActorPermission(permissionFor(entityType), game);

  const fieldErrors: UploadLogoFieldErrors = {};

  const file = formData.get("file");
  const themeRaw = String(formData.get("theme") ?? "").trim();
  const from = String(formData.get("from") ?? "").trim();
  const until = String(formData.get("until") ?? "").trim();

  if (!(file instanceof File) || file.size === 0) fieldErrors.file = "required";
  else if (file.size > MAX_IMAGE_BYTES) fieldErrors.file = "tooLarge";

  let theme: string | null = null;
  if (themeRaw) {
    if (!(THEMES as readonly string[]).includes(themeRaw)) fieldErrors.theme = "invalid";
    else theme = themeRaw;
  }

  if (from && !DATE_RE.test(from)) fieldErrors.from = "invalidDate";
  if (until && !DATE_RE.test(until)) fieldErrors.until = "invalidDate";
  if (!fieldErrors.from && !fieldErrors.until && isRangeOrderInvalid(from, until)) fieldErrors.until = "beforeStart";

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  // The page that rendered this form may be stale — confirm the entity
  // still exists before doing any real work (upload, DB write).
  if (!(await entityExists(game, entityType, entityId))) return { ok: false, fieldErrors: { file: "notFound" } };

  const plan = await planLogoPeriod(game, entityType, entityId, theme, from, until, { replaceSameStart: true });
  if (plan.conflict) return { ok: false, fieldErrors: { from: "overlap" }, conflict: plan.conflict };

  const buffer = Buffer.from(await (file as File).arrayBuffer());
  const validation = await validateImageBuffer(buffer);
  if (!validation.ok) return { ok: false, fieldErrors: { file: validation.error } };

  const storedResult = await tryStoreLogoPair(entityType, buffer);
  if (!storedResult.ok) return { ok: false, fieldErrors: { file: storedResult.error } };
  const stored = storedResult.logo;

  const period = utcDayPeriod(from, until);

  try {
    await db.transaction(async (tx) => {
      for (const row of plan.toClose) {
        await tx
          .update(logos)
          .set({ period: closeRange(row.period, utcDayBound(from)) })
          .where(eq(logos.id, row.id));
      }

      for (const row of plan.toReplace) {
        await tx.delete(logos).where(eq(logos.id, row.id));
        await logLogoChange(tx, game, entityType, entityId, actorUserId, "Deleted", row.id);
      }

      await tx.insert(logos).values({ id: stored.id, entityType, entityId, game: logoGameOf(entityType, game), period, theme, isVisible: true });
      await logLogoChange(tx, game, entityType, entityId, actorUserId, "Added", stored.id);
    });
  } catch (error) {
    // Don't leave orphaned files in the bucket if the DB write failed.
    await deleteLogoFiles(entityType, stored.id).catch(() => {});
    console.error("[logos] database write failed (%s #%d)", entityType, entityId, error);
    return { ok: false, fieldErrors: { file: "saveFailed" } };
  }

  // Only once the rows are gone for good, a rolled back write keeps its files.
  for (const row of plan.toReplace) await deleteLogoFiles(entityType, row.id).catch(() => {});

  return { ok: true };
}

export type UpdateLogoField = "file" | "theme" | "from" | "until";
export type UpdateLogoFieldErrors = Partial<Record<UpdateLogoField, string>>;
export type UpdateLogoResult = { ok: true } | { ok: false; fieldErrors: UpdateLogoFieldErrors; conflict?: LogoConflict };

/**
 * Edits an existing logo entry in place (theme/dates), and optionally the
 * image itself — replaced at the same uuid/keys via replaceLogoFiles, so
 * the URL never changes and nothing else needs updating. Unlike upload,
 * the file is optional here (omit it to just edit dates/theme).
 */
export async function updateEntityLogo(game: GameSlug, entityType: LogoEntityType, logoId: string, formData: FormData): Promise<UpdateLogoResult> {
  const { userId: actorUserId } = await requireActorPermission(permissionFor(entityType), game);

  const [existing] = await db
    .select({ id: logos.id, entityId: logos.entityId })
    .from(logos)
    .where(and(eq(logos.id, logoId), eq(logos.entityType, entityType), logoGameClause(entityType, game)))
    .limit(1);
  // A person's photo is shared by every game, editing it takes a profile in the game the actor manages.
  if (!existing || (entityType === "person" && !(await entityExists(game, entityType, existing.entityId))))
    return { ok: false, fieldErrors: { file: "notFound" } };

  const fieldErrors: UpdateLogoFieldErrors = {};

  const file = formData.get("file");
  const themeRaw = String(formData.get("theme") ?? "").trim();
  const from = String(formData.get("from") ?? "").trim();
  const until = String(formData.get("until") ?? "").trim();

  const hasFile = file instanceof File && file.size > 0;
  if (file instanceof File && file.size > 0 && file.size > MAX_IMAGE_BYTES) fieldErrors.file = "tooLarge";

  let theme: string | null = null;
  if (themeRaw) {
    if (!(THEMES as readonly string[]).includes(themeRaw)) fieldErrors.theme = "invalid";
    else theme = themeRaw;
  }

  if (from && !DATE_RE.test(from)) fieldErrors.from = "invalidDate";
  if (until && !DATE_RE.test(until)) fieldErrors.until = "invalidDate";
  if (!fieldErrors.from && !fieldErrors.until && isRangeOrderInvalid(from, until)) fieldErrors.until = "beforeStart";

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const plan = await planLogoPeriod(game, entityType, existing.entityId, theme, from, until, { excludeId: logoId });
  if (plan.conflict) return { ok: false, fieldErrors: { from: "overlap" }, conflict: plan.conflict };

  let buffer: Buffer | null = null;
  if (hasFile) {
    const uploaded = Buffer.from(await (file as File).arrayBuffer());
    const validation = await validateImageBuffer(uploaded);
    if (!validation.ok) return { ok: false, fieldErrors: { file: validation.error } };
    buffer = uploaded;
  }

  // Image first: a failed replacement must not leave the dates/theme half edited.
  if (buffer) {
    const replaced = await tryReplaceLogoFiles(entityType, logoId, buffer);
    if (!replaced.ok) return { ok: false, fieldErrors: { file: replaced.error } };
  }

  const period = utcDayPeriod(from, until);

  try {
    await db.transaction(async (tx) => {
      for (const row of plan.toClose) {
        await tx
          .update(logos)
          .set({ period: closeRange(row.period, utcDayBound(from)) })
          .where(eq(logos.id, row.id));
      }

      await tx.update(logos).set({ theme, period }).where(eq(logos.id, logoId));
      await logLogoChange(tx, game, entityType, existing.entityId, actorUserId, "Updated", logoId);
    });
  } catch (error) {
    console.error("[logos] database write failed (%s logo %s)", entityType, logoId, error);
    return { ok: false, fieldErrors: { file: "saveFailed" } };
  }

  return { ok: true };
}

export type DeleteLogoResult = { ok: true } | { ok: false; error: "notFound" };

export async function deleteEntityLogo(game: GameSlug, entityType: LogoEntityType, logoId: string): Promise<DeleteLogoResult> {
  const { userId: actorUserId } = await requireActorPermission(permissionFor(entityType), game);

  const [row] = await db
    .select({ id: logos.id, entityId: logos.entityId })
    .from(logos)
    .where(and(eq(logos.id, logoId), eq(logos.entityType, entityType), logoGameClause(entityType, game)))
    .limit(1);
  if (!row || (entityType === "person" && !(await entityExists(game, entityType, row.entityId)))) return { ok: false, error: "notFound" };

  await db.transaction(async (tx) => {
    await tx.delete(logos).where(eq(logos.id, logoId));
    await logLogoChange(tx, game, entityType, row.entityId, actorUserId, "Deleted", logoId);
  });
  await deleteLogoFiles(entityType, logoId).catch(() => {});

  return { ok: true };
}
