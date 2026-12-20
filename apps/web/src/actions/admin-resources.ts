/**
 * GC-Stats - admin-resources
 *
 * Admin server actions of the public resources page: categories, links and
 * link images. Translations run after the response.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { and, eq } from "drizzle-orm";
import { after } from "next/server";
import { adminDb as db } from "@gc-stats/db/client";
import { gameTables, PERMISSIONS } from "@gc-stats/db";
import { isGameSlug, type GameSlug } from "@gc-stats/db/game";
import { validateImageBuffer, storeResourceImage, deleteResourceImage, MAX_IMAGE_BYTES } from "@gc-stats/storage";
import { requireActorPermission } from "@/lib/rbac";
import { isValidUrl } from "@/lib/admin-validation";
import { fillResourceTranslations } from "@/lib/resources-translate";
import { RESOURCE_DESCRIPTION_MAX, RESOURCE_TITLE_MAX, RESOURCE_URL_MAX, isResourceIcon, hasUnbalancedBraces } from "@/lib/resources";

/** Checks the permission for `game` and returns its tables. */
async function requireResourcesActor(game: GameSlug) {
  // Re-checked here: a server action is reachable as its own POST endpoint, with any `game` value.
  if (!isGameSlug(game)) throw new Error("Unknown game");
  await requireActorPermission(PERMISSIONS.resourcesManage, game);
  return gameTables(game);
}

export type ResourceField = "titleEn" | "descriptionEn" | "url" | "imageUrl" | "icon" | "categoryId" | "order";
export type ResourceFieldErrors = Partial<Record<ResourceField, "required" | "tooLong" | "invalid" | "notFound" | "braces">>;
export type ResourceResult = { ok: true } | { ok: false; fieldErrors: ResourceFieldErrors };
export type DeleteResourceResult = { ok: true } | { ok: false; error: "notFound" };

export type ResourceCategoryInput = { titleEn: string; order: string };
export type ResourceLinkInput = {
  categoryId: string;
  titleEn: string;
  descriptionEn: string;
  url: string;
  imageUrl: string;
  icon: string;
  order: string;
};

function parseOrder(value: string): number | null {
  const order = value.trim() === "" ? 0 : Number(value);
  return Number.isInteger(order) && order >= 0 && order <= 100_000 ? order : null;
}

function validateTitles(input: { titleEn: string }, errors: ResourceFieldErrors): void {
  if (!input.titleEn.trim()) errors.titleEn = "required";
  else if (input.titleEn.trim().length > RESOURCE_TITLE_MAX) errors.titleEn = "tooLong";
  else if (hasUnbalancedBraces(input.titleEn)) errors.titleEn = "braces";
}

/** A save made in the meantime changes `updatedAt`, the stale translations are then dropped. */
function translateCategory(game: GameSlug, id: number): void {
  const { resourceCategories } = gameTables(game);
  after(async () => {
    const [row] = await db.select().from(resourceCategories).where(eq(resourceCategories.id, id)).limit(1);
    if (!row) return;
    const translations = await fillResourceTranslations(row);
    await db
      .update(resourceCategories)
      .set({ translations })
      .where(and(eq(resourceCategories.id, id), eq(resourceCategories.updatedAt, row.updatedAt)));
  });
}

function translateLink(game: GameSlug, id: number): void {
  const { resourceLinks } = gameTables(game);
  after(async () => {
    const [row] = await db.select().from(resourceLinks).where(eq(resourceLinks.id, id)).limit(1);
    if (!row) return;
    const translations = await fillResourceTranslations(row);
    await db
      .update(resourceLinks)
      .set({ translations })
      .where(and(eq(resourceLinks.id, id), eq(resourceLinks.updatedAt, row.updatedAt)));
  });
}

/** `id` null creates the category. */
export async function saveResourceCategory(game: GameSlug, id: number | null, input: ResourceCategoryInput): Promise<ResourceResult> {
  const { resourceCategories } = await requireResourcesActor(game);

  const fieldErrors: ResourceFieldErrors = {};
  validateTitles(input, fieldErrors);
  const order = parseOrder(input.order);
  if (order === null) fieldErrors.order = "invalid";
  if (order === null || Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  // Set from JS (millisecond precision) so the translation guard can compare it back.
  const values = { titleEn: input.titleEn.trim(), order, updatedAt: new Date() };

  let savedId: number;
  if (id === null) {
    const [created] = await db.insert(resourceCategories).values(values).returning({ id: resourceCategories.id });
    if (!created) throw new Error("Insert returned no row");
    savedId = created.id;
  } else {
    const [existing] = await db.select().from(resourceCategories).where(eq(resourceCategories.id, id)).limit(1);
    if (!existing) return { ok: false, fieldErrors: { titleEn: "notFound" } };
    const stale = existing.titleEn !== values.titleEn;
    await db
      .update(resourceCategories)
      .set({ ...values, ...(stale ? { translations: {} } : {}) })
      .where(eq(resourceCategories.id, id));
    savedId = id;
  }

  translateCategory(game, savedId);
  return { ok: true };
}

/** `id` null creates the link. */
export async function saveResourceLink(game: GameSlug, id: number | null, input: ResourceLinkInput): Promise<ResourceResult> {
  const { resourceCategories, resourceLinks } = await requireResourcesActor(game);

  const fieldErrors: ResourceFieldErrors = {};
  validateTitles(input, fieldErrors);

  const descriptionEn = input.descriptionEn.trim();
  if (descriptionEn.length > RESOURCE_DESCRIPTION_MAX) fieldErrors.descriptionEn = "tooLong";
  else if (hasUnbalancedBraces(descriptionEn)) fieldErrors.descriptionEn = "braces";

  const url = input.url.trim();
  if (!url) fieldErrors.url = "required";
  else if (url.length > RESOURCE_URL_MAX) fieldErrors.url = "tooLong";
  else if (!isValidUrl(url)) fieldErrors.url = "invalid";

  const imageUrl = input.imageUrl.trim();
  if (imageUrl.length > RESOURCE_URL_MAX) fieldErrors.imageUrl = "tooLong";
  else if (imageUrl && !isValidUrl(imageUrl)) fieldErrors.imageUrl = "invalid";

  if (input.icon && !isResourceIcon(input.icon)) fieldErrors.icon = "invalid";

  const order = parseOrder(input.order);
  if (order === null) fieldErrors.order = "invalid";

  const categoryId = Number(input.categoryId);
  const [category] =
    Number.isInteger(categoryId) && categoryId > 0
      ? await db.select({ id: resourceCategories.id }).from(resourceCategories).where(eq(resourceCategories.id, categoryId)).limit(1)
      : [];
  if (!category) fieldErrors.categoryId = "required";

  if (order === null || Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const values = {
    categoryId,
    titleEn: input.titleEn.trim(),
    descriptionEn: descriptionEn || null,
    url,
    imageUrl: imageUrl || null,
    // An image always wins over the icon.
    icon: imageUrl ? null : input.icon || null,
    order,
    updatedAt: new Date(),
  };

  let savedId: number;
  if (id === null) {
    const [created] = await db.insert(resourceLinks).values(values).returning({ id: resourceLinks.id });
    if (!created) throw new Error("Insert returned no row");
    savedId = created.id;
  } else {
    const [existing] = await db.select().from(resourceLinks).where(eq(resourceLinks.id, id)).limit(1);
    if (!existing) return { ok: false, fieldErrors: { titleEn: "notFound" } };
    const stale = existing.titleEn !== values.titleEn || existing.descriptionEn !== values.descriptionEn;
    await db
      .update(resourceLinks)
      .set({ ...values, ...(stale ? { translations: {} } : {}) })
      .where(eq(resourceLinks.id, id));
    savedId = id;
    if (existing.imageUrl && existing.imageUrl !== values.imageUrl) await deleteResourceImage(existing.imageUrl).catch(() => {});
  }

  translateLink(game, savedId);
  return { ok: true };
}

/** Deletes the category and, by cascade, its links. */
export async function deleteResourceCategory(game: GameSlug, id: number): Promise<DeleteResourceResult> {
  const { resourceCategories, resourceLinks } = await requireResourcesActor(game);

  const links = await db.select({ imageUrl: resourceLinks.imageUrl }).from(resourceLinks).where(eq(resourceLinks.categoryId, id));
  const [deleted] = await db.delete(resourceCategories).where(eq(resourceCategories.id, id)).returning({ id: resourceCategories.id });
  if (!deleted) return { ok: false, error: "notFound" };

  for (const link of links) {
    if (link.imageUrl) await deleteResourceImage(link.imageUrl).catch(() => {});
  }
  return { ok: true };
}

export async function deleteResourceLink(game: GameSlug, id: number): Promise<DeleteResourceResult> {
  const { resourceLinks } = await requireResourcesActor(game);

  const [deleted] = await db.delete(resourceLinks).where(eq(resourceLinks.id, id)).returning({ imageUrl: resourceLinks.imageUrl });
  if (!deleted) return { ok: false, error: "notFound" };

  if (deleted.imageUrl) await deleteResourceImage(deleted.imageUrl).catch(() => {});
  return { ok: true };
}

export type UploadResourceImageResult = { ok: true; url: string } | { ok: false; error: "required" | "tooLarge" | "invalidImage" };

export async function uploadResourceImage(game: GameSlug, formData: FormData): Promise<UploadResourceImageResult> {
  await requireResourcesActor(game);

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "required" };
  if (file.size > MAX_IMAGE_BYTES) return { ok: false, error: "tooLarge" };

  const buffer = Buffer.from(await file.arrayBuffer());
  const validation = await validateImageBuffer(buffer);
  if (!validation.ok) return { ok: false, error: validation.error === "tooLarge" ? "tooLarge" : "invalidImage" };

  const stored = await storeResourceImage(buffer);
  return { ok: true, url: stored.url };
}
