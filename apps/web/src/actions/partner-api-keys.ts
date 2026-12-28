/**
 * GC-Stats - partner-api-keys
 *
 * Self service of partner keys from /dashboard: an account or organization with partner access creates, edits,
 * regenerates and deletes its own keys. Access itself is granted and removed by admins (actions/admin-api-keys.ts).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { and, eq, isNull } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { apiKeys, ORGANIZATION_PERMISSIONS } from "@gc-stats/db";
import { requireApiKeyActor, requireDashboardOrgActorPermission } from "@/lib/dashboard-rbac";
import { logActivity, type ActivityLogClient } from "@/lib/activity-log";
import { generatePlainApiKey, hashApiKey } from "@/lib/api-key-crypto";
import { parseApiKeyScopes } from "@/lib/api-key-scopes";
import { softDeletePartnerKey } from "@/lib/partner-api/delete-key";
import { getPartnerAccount, keyOwnerCondition, type ApiKeyOwner } from "@/lib/partner-api/accounts";
import { validateApiKeyInput, type ApiKeyFieldErrors, type ApiKeyInput } from "@/lib/partner-api/validation";
import type { RegenerateApiKeyResult } from "@/lib/dashboard-api-keys";

export type CreatePartnerKeyResult = { ok: true; plainKey: string } | { ok: false; fieldErrors: ApiKeyFieldErrors; error?: "noPartnerAccount" };
export type UpdatePartnerKeyResult = { ok: true } | { ok: false; fieldErrors: ApiKeyFieldErrors; error?: "notFound" | "regenerateRequired" };
export type DeletePartnerKeyResult = { ok: true } | { ok: false; error: "notFound" };

/** `organizationId` null means the signed in user's personal keys. */
async function requireKeyOwner(organizationId: number | null): Promise<{ actorUserId: string; owner: ApiKeyOwner }> {
  if (organizationId === null) {
    const { userId } = await requireApiKeyActor();
    return { actorUserId: userId, owner: { type: "user", userId } };
  }
  const { userId } = await requireDashboardOrgActorPermission(organizationId, ORGANIZATION_PERMISSIONS.apiKeysManage);
  return { actorUserId: userId, owner: { type: "organization", organizationId } };
}

/** The key must be a partner key of this very owner. */
const ownedKey = (owner: ApiKeyOwner, id: number) => and(eq(apiKeys.id, id), eq(apiKeys.kind, "partner"), isNull(apiKeys.deletedAt), keyOwnerCondition(owner));

const isKeyId = (id: unknown): id is number => typeof id === "number" && Number.isInteger(id) && id > 0;

/** `client` is the transaction of the write: a change is never committed without its entry. */
function log(client: ActivityLogClient, actorUserId: string, owner: ApiKeyOwner, id: number, event: "created" | "updated" | "deleted", section: string) {
  return logActivity(
    {
      subject: "apiKey",
      subjectId: id,
      event,
      description: `Partner API key #${id}: ${section}`,
      actorUserId,
      properties: { section, ...(owner.type === "organization" ? { organizationId: owner.organizationId } : {}) },
    },
    client,
  );
}

export async function createPartnerApiKey(organizationId: number | null, input: ApiKeyInput, scopes: unknown): Promise<CreatePartnerKeyResult> {
  const { actorUserId, owner } = await requireKeyOwner(organizationId);
  const validated = validateApiKeyInput(input);
  if (!validated.ok) return { ok: false, fieldErrors: validated.fieldErrors };
  const granted = parseApiKeyScopes(scopes, owner.type);
  if (!granted) return { ok: false, fieldErrors: { scopes: "invalid" } };
  if (!(await getPartnerAccount(owner))) return { ok: false, fieldErrors: {}, error: "noPartnerAccount" };

  const plainKey = generatePlainApiKey();
  await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(apiKeys)
      .values({
        userId: owner.type === "user" ? owner.userId : null,
        organizationId: owner.type === "organization" ? owner.organizationId : null,
        ...validated.value,
        scopes: granted,
        keyHash: hashApiKey(plainKey),
      })
      .returning({ id: apiKeys.id });
    if (!row) throw new Error("partner API key insert returned no row");
    await log(tx, actorUserId, owner, row.id, "created", "create");
  });
  return { ok: true, plainKey };
}

export async function updatePartnerApiKey(organizationId: number | null, id: number, input: ApiKeyInput, scopes: unknown): Promise<UpdatePartnerKeyResult> {
  const { actorUserId, owner } = await requireKeyOwner(organizationId);
  if (!isKeyId(id)) return { ok: false, fieldErrors: {}, error: "notFound" };
  const validated = validateApiKeyInput(input);
  if (!validated.ok) return { ok: false, fieldErrors: validated.fieldErrors };
  const granted = parseApiKeyScopes(scopes, owner.type);
  if (!granted) return { ok: false, fieldErrors: { scopes: "invalid" } };

  return db.transaction(async (tx): Promise<UpdatePartnerKeyResult> => {
    const updated = await tx
      .update(apiKeys)
      .set({ ...validated.value, scopes: granted })
      // In the write itself, so that an admin regenerating at the same time cannot slip in between.
      .where(and(ownedKey(owner, id), granted.length > 0 ? eq(apiKeys.secretSeenByAdmin, false) : undefined))
      .returning({ id: apiKeys.id });
    if (updated.length === 0) {
      const [owned] = await tx.select({ id: apiKeys.id }).from(apiKeys).where(ownedKey(owner, id)).limit(1);
      return { ok: false, fieldErrors: {}, error: owned ? "regenerateRequired" : "notFound" };
    }
    await log(tx, actorUserId, owner, id, "updated", "edit");
    return { ok: true };
  });
}

export async function regeneratePartnerApiKey(organizationId: number | null, id: number): Promise<RegenerateApiKeyResult> {
  const { actorUserId, owner } = await requireKeyOwner(organizationId);
  if (!isKeyId(id)) return { ok: false, error: "notFound" };

  const plainKey = generatePlainApiKey();
  return db.transaction(async (tx): Promise<RegenerateApiKeyResult> => {
    const updated = await tx
      .update(apiKeys)
      .set({ keyHash: hashApiKey(plainKey), secretSeenByAdmin: false })
      .where(ownedKey(owner, id))
      .returning({ id: apiKeys.id });
    if (updated.length === 0) return { ok: false, error: "notFound" };
    await log(tx, actorUserId, owner, id, "updated", "regenerate");
    return { ok: true, plainKey };
  });
}

/** Deletes the key and its webhooks. */
export async function deletePartnerApiKey(organizationId: number | null, id: number): Promise<DeletePartnerKeyResult> {
  const { actorUserId, owner } = await requireKeyOwner(organizationId);
  if (!isKeyId(id)) return { ok: false, error: "notFound" };

  const [owned] = await db.select({ id: apiKeys.id }).from(apiKeys).where(ownedKey(owner, id)).limit(1);
  if (!owned) return { ok: false, error: "notFound" };
  await db.transaction(async (tx) => {
    await softDeletePartnerKey(id, tx);
    await log(tx, actorUserId, owner, id, "deleted", "delete");
  });
  return { ok: true };
}
