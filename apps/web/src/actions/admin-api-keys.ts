/**
 * GC-Stats - admin-api-keys
 *
 * Admin server actions for API key management. Creation is admin-only for
 * every key, personal or organization-scoped; organizations can only
 * view/regenerate their own keys from the dashboard.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */
"use server";
import { and, eq, isNull } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { apiKeys, users, organizations, partnerApiAccounts, webhookEndpoints, PERMISSIONS } from "@gc-stats/db";
import { requireActorPermission, requireActorAccess } from "@/lib/rbac";
import { generatePlainApiKey, hashApiKey } from "@/lib/api-key-crypto";
import { searchOrganizationsQuery, type OrganizationPickerResult } from "@/lib/organization-search";
import { parseRateLimit, validateApiKeyInput, type ApiKeyFieldErrors, type ApiKeyInput } from "@/lib/partner-api/validation";
import { accountOwnerCondition, getPartnerAccount, type ApiKeyOwner } from "@/lib/partner-api/accounts";
import { logActivity } from "@/lib/activity-log";
import { softDeletePartnerKey } from "@/lib/partner-api/delete-key";
async function requireApiKeysActor(): Promise<void> {
  // Re-checked here, not just relied on from the /admin layout guard — a
  // server action is reachable as its own POST endpoint regardless of which
  // page rendered the form that calls it.
  await requireActorPermission(PERMISSIONS.apiKeysManage);
}
export type CreateApiKeyResult =
  | { ok: true; id: number; plainKey: string }
  | { ok: false; fieldErrors: ApiKeyFieldErrors; error?: "userNotFound" | "organizationNotFound" | "noPartnerAccount" };
/** A key by id, deleted ones excluded. */
const liveKey = (id: number) => and(eq(apiKeys.id, id), isNull(apiKeys.deletedAt));

/** `userId` is taken in the log properties by the actor, hence the prefix. */
const ownerProperties = (owner: ApiKeyOwner) => (owner.type === "user" ? { ownerUserId: owner.userId } : { organizationId: owner.organizationId });

async function ownerExists(owner: ApiKeyOwner): Promise<boolean> {
  const [row] =
    owner.type === "user"
      ? await db.select({ id: users.id }).from(users).where(eq(users.id, owner.userId)).limit(1)
      : await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, owner.organizationId)).limit(1);
  return !!row;
}

/** Key issued on behalf of an owner who already has partner access, owners create their own from /dashboard. */
export async function createApiKey(owner: ApiKeyOwner, input: ApiKeyInput): Promise<CreateApiKeyResult> {
  await requireApiKeysActor();
  if (!(await ownerExists(owner))) return { ok: false, fieldErrors: {}, error: owner.type === "user" ? "userNotFound" : "organizationNotFound" };

  const validated = validateApiKeyInput(input);
  if (!validated.ok) return { ok: false, fieldErrors: validated.fieldErrors };
  if (!(await getPartnerAccount(owner))) return { ok: false, fieldErrors: {}, error: "noPartnerAccount" };

  const plainKey = generatePlainApiKey();
  const [created] = await db
    .insert(apiKeys)
    .values({
      userId: owner.type === "user" ? owner.userId : null,
      organizationId: owner.type === "organization" ? owner.organizationId : null,
      ...validated.value,
      keyHash: hashApiKey(plainKey),
      isActive: true,
      secretSeenByAdmin: true,
    })
    .returning({ id: apiKeys.id });
  if (!created) throw new Error("Insert returned no row");

  return { ok: true, id: created.id, plainKey };
}

export type SavePartnerAccountResult =
  { ok: true } | { ok: false; fieldErrors: { rateLimit?: "invalid" }; error?: "userNotFound" | "organizationNotFound" | "alreadyPartner" | "notFound" };

/** Grants partner access to an account or organization (`create`), or changes its global rate limit (`edit`). */
export async function savePartnerAccount(owner: ApiKeyOwner, rateLimit: string, mode: "create" | "edit"): Promise<SavePartnerAccountResult> {
  const { userId: actorUserId } = await requireActorPermission(PERMISSIONS.apiKeysManage);
  if (!(await ownerExists(owner))) return { ok: false, fieldErrors: {}, error: owner.type === "user" ? "userNotFound" : "organizationNotFound" };
  const parsed = parseRateLimit(rateLimit);
  if (!parsed.ok) return { ok: false, fieldErrors: { rateLimit: "invalid" } };

  const saved = await db.transaction(async (tx) => {
    const [row] =
      mode === "edit"
        ? await tx.update(partnerApiAccounts).set({ rateLimit: parsed.value }).where(accountOwnerCondition(owner)).returning({ id: partnerApiAccounts.id })
        : await tx
            .insert(partnerApiAccounts)
            .values({
              userId: owner.type === "user" ? owner.userId : null,
              organizationId: owner.type === "organization" ? owner.organizationId : null,
              rateLimit: parsed.value,
            })
            // Granting twice must not silently replace the current limit.
            .onConflictDoNothing()
            .returning({ id: partnerApiAccounts.id });
    if (!row) return false;

    await logActivity(
      {
        subject: "partnerAccount",
        subjectId: row.id,
        event: mode === "create" ? "created" : "updated",
        description: `Saved partner API account #${row.id}`,
        actorUserId,
        properties: { ...ownerProperties(owner), rateLimit: parsed.value },
      },
      tx,
    );
    return true;
  });
  if (!saved) return { ok: false, fieldErrors: {}, error: mode === "edit" ? "notFound" : "alreadyPartner" };
  return { ok: true };
}

/** Removes partner access: the keys stay but answer 403 and their webhooks stop, until access is granted again. */
export async function removePartnerAccount(owner: ApiKeyOwner): Promise<{ ok: true } | { ok: false; error: "notFound" }> {
  const { userId: actorUserId } = await requireActorPermission(PERMISSIONS.apiKeysManage);
  return db.transaction(async (tx): Promise<{ ok: true } | { ok: false; error: "notFound" }> => {
    const [row] = await tx.delete(partnerApiAccounts).where(accountOwnerCondition(owner)).returning({ id: partnerApiAccounts.id });
    if (!row) return { ok: false, error: "notFound" };
    // The row is gone: the entry is what says whose access it was.
    await logActivity(
      {
        subject: "partnerAccount",
        subjectId: row.id,
        event: "deleted",
        description: `Removed partner API account #${row.id}`,
        actorUserId,
        properties: ownerProperties(owner),
      },
      tx,
    );
    return { ok: true };
  });
}

/** Typo-tolerant organization search backing OrganizationPicker in the create-key dialog. */
export async function searchOrganizationsForApiKey(query: string): Promise<OrganizationPickerResult[]> {
  await requireActorAccess();
  return searchOrganizationsQuery(query);
}
export type UpdateApiKeyResult = { ok: true } | { ok: false; fieldErrors: ApiKeyFieldErrors; error?: "notFound" };
export async function updateApiKeyMeta(id: number, input: ApiKeyInput): Promise<UpdateApiKeyResult> {
  await requireApiKeysActor();
  const [existing] = await db.select({ id: apiKeys.id }).from(apiKeys).where(liveKey(id)).limit(1);
  if (!existing) return { ok: false, fieldErrors: {}, error: "notFound" };
  const validated = validateApiKeyInput(input);
  if (!validated.ok) return { ok: false, fieldErrors: validated.fieldErrors };
  await db.update(apiKeys).set(validated.value).where(eq(apiKeys.id, id));
  return { ok: true };
}
export type RegenerateApiKeyResult = { ok: true; plainKey: string } | { ok: false; error: "notFound" };
export async function regenerateApiKey(id: number): Promise<RegenerateApiKeyResult> {
  await requireApiKeysActor();
  const [existing] = await db.select({ kind: apiKeys.kind }).from(apiKeys).where(liveKey(id)).limit(1);
  // Public keys are never regenerated: the owner creates a new one.
  if (!existing || existing.kind !== "partner") return { ok: false, error: "notFound" };
  const plainKey = generatePlainApiKey();
  // The admin sees the new key: it must not carry the rights the owner granted to theirs.
  await db
    .update(apiKeys)
    .set({ keyHash: hashApiKey(plainKey), scopes: [], secretSeenByAdmin: true })
    .where(eq(apiKeys.id, id));
  return { ok: true, plainKey };
}
export type ToggleApiKeyResult = { ok: true } | { ok: false; error: "notFound" };
/** Partner keys can only be reactivated: partners are cut off by removing their access, not key by key. */
export async function toggleApiKeyActive(id: number, isActive: boolean): Promise<ToggleApiKeyResult> {
  await requireApiKeysActor();
  const [existing] = await db.select({ kind: apiKeys.kind }).from(apiKeys).where(liveKey(id)).limit(1);
  if (!existing || (!isActive && existing.kind === "partner")) return { ok: false, error: "notFound" };
  await db.transaction(async (tx) => {
    await tx.update(apiKeys).set({ isActive }).where(eq(apiKeys.id, id));
    // Webhooks belong to the key: deactivating it drops them for good.
    if (!isActive) await tx.delete(webhookEndpoints).where(eq(webhookEndpoints.apiKeyId, id));
  });
  return { ok: true };
}
export type DeleteApiKeyResult = { ok: true } | { ok: false; error: "notFound" };
export async function deleteApiKey(id: number): Promise<DeleteApiKeyResult> {
  await requireApiKeysActor();
  const [existing] = await db.select({ kind: apiKeys.kind }).from(apiKeys).where(liveKey(id)).limit(1);
  if (!existing) return { ok: false, error: "notFound" };
  if (existing.kind === "partner") await softDeletePartnerKey(id);
  else await db.delete(apiKeys).where(eq(apiKeys.id, id));
  return { ok: true };
}
