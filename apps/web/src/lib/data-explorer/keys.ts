/**
 * GC-Stats - data-explorer keys
 *
 * The model keys of a user or of an organization: checks, storage (encrypted),
 * the preferred one and the members kept away from an organization's. Server only.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, isNull, ne, or } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { dataExplorerApiKeys, dataExplorerOrgKeyBlocks, users } from "@gc-stats/db";
import { decrypt, encrypt } from "@/lib/encryption";
import { checkRateLimit } from "@/lib/rate-limit";
import { parseBaseUrl, parseModelName } from "./custom-endpoint";
import { checkEndpoint, checkModelKey, listEndpointModels, MODEL_PROVIDERS, type ModelCredentials, type ModelProvider } from "./nl-providers";
import type { EndpointError, ModelEndpoint } from "./types";

const SALT = "gc-stats:data-explorer-key:v1";

const MIN_KEY_LENGTH = 20;
// Self hosted servers often use short tokens.
const MIN_CUSTOM_KEY_LENGTH = 8;
const MAX_KEY_LENGTH = 500;

/** As seen the last time the provider was asked something with the key. */
export type KeyStatus = "ok" | "rejected" | "exhausted";
/** `endpoint` is only given to the owner of a custom key, never to the members of an organization. */
export type OwnKey = { provider: ModelProvider; active: boolean; linkedAt: string; status: KeyStatus; endpoint?: ModelEndpoint };
export type KeyOwner = { userId: string } | { organizationId: number };
function readStored(keyEncrypted: string): Omit<ModelCredentials, "provider"> | null {
  try {
    return JSON.parse(decrypt(keyEncrypted, SALT)) as Omit<ModelCredentials, "provider">;
  } catch {
    // Unreadable after a change of AUTH_SECRET: it has to be linked again.
    return null;
  }
}

const keyStatus = (value: string | null): KeyStatus => (value === "rejected" || value === "exhausted" ? value : "ok");
export type KeyCheckError = "email" | "required" | "format" | "rateLimited" | "rejected" | "noProduct" | "unreachable" | EndpointError;

const ownedBy = (owner: KeyOwner) =>
  "userId" in owner ? eq(dataExplorerApiKeys.userId, owner.userId) : eq(dataExplorerApiKeys.organizationId, owner.organizationId);

export async function hasAccountEmail(userId: string): Promise<boolean> {
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
  return Boolean(user?.email);
}

function parseKey(key: unknown, minLength: number): { ok: true; apiKey: string } | { ok: false; error: "required" | "format" } {
  const apiKey = typeof key === "string" ? key.trim() : "";
  if (!apiKey) return { ok: false, error: "required" };
  // Printable ASCII without spaces: anything else cannot travel in a header.
  if (apiKey.length < minLength || apiKey.length > MAX_KEY_LENGTH || !/^[\x21-\x7e]+$/.test(apiKey)) return { ok: false, error: "format" };
  return { ok: true, apiKey };
}

/** A submitted key, checked for shape and accepted by its provider. `endpoint` is only read for a custom one. */
export async function checkSubmittedKey(
  userId: string,
  provider: ModelProvider,
  key: unknown,
  endpoint?: unknown,
): Promise<{ ok: true; credentials: ModelCredentials } | { ok: false; error: KeyCheckError }> {
  // Critical alerts about the key (a leak for instance) are sent to this address.
  if (!(await hasAccountEmail(userId))) return { ok: false, error: "email" };
  const submitted = (typeof endpoint === "object" && endpoint !== null ? endpoint : {}) as { baseUrl?: unknown; model?: unknown };
  const base = provider === "custom" ? parseBaseUrl(submitted.baseUrl) : null;
  if (base && !base.ok) return base;
  const parsed = parseKey(key, provider === "custom" ? MIN_CUSTOM_KEY_LENGTH : MIN_KEY_LENGTH);
  if (!parsed.ok) return parsed;
  const model = provider === "custom" ? parseModelName(submitted.model) : null;
  if (model && !model.ok) return model;
  if (!(await checkRateLimit(`data-explorer:key:${userId}`, 60 * 60_000, 10))) return { ok: false, error: "rateLimited" };

  const { apiKey } = parsed;
  if (provider === "custom") {
    const credentials: ModelCredentials = { provider, apiKey, baseUrl: base!.baseUrl, model: model!.model };
    const check = await checkEndpoint(credentials);
    return check.ok ? { ok: true, credentials } : { ok: false, error: check.reason };
  }
  const check = await checkModelKey(provider, apiKey);
  if (!check.ok) return { ok: false, error: check.reason };
  return { ok: true, credentials: { provider, apiKey, productId: check.productId } };
}

export type ModelListResult = { ok: true; models: string[] } | { ok: false; error: KeyCheckError };

/** The model choices offered while a custom endpoint is being linked. Nothing is stored. */
export async function listSubmittedModels(userId: string, baseUrl: unknown, key: unknown): Promise<ModelListResult> {
  const base = parseBaseUrl(baseUrl);
  if (!base.ok) return base;
  const parsed = parseKey(key, MIN_CUSTOM_KEY_LENGTH);
  if (!parsed.ok) return parsed;
  if (!(await checkRateLimit(`data-explorer:models:${userId}`, 60 * 60_000, 20))) return { ok: false, error: "rateLimited" };
  const list = await listEndpointModels(base.baseUrl, parsed.apiKey);
  return list.ok ? list : { ok: false, error: list.reason };
}

export const isModelProvider = (value: unknown): value is ModelProvider => (MODEL_PROVIDERS as readonly unknown[]).includes(value);

export async function listKeys(owner: KeyOwner): Promise<OwnKey[]> {
  const rows = await db.select().from(dataExplorerApiKeys).where(ownedBy(owner));
  return rows.flatMap((row) => {
    if (!isModelProvider(row.provider)) return [];
    const stored = row.provider === "custom" ? readStored(row.keyEncrypted) : null;
    const endpoint = stored?.baseUrl && stored.model ? { baseUrl: stored.baseUrl, model: stored.model } : undefined;
    return [{ provider: row.provider, active: row.isActive, linkedAt: row.linkedAt.toISOString(), status: keyStatus(row.lastValidationStatus), endpoint }];
  });
}

/** The organization's keys this member was not forbidden to use. */
export async function listUsableOrgKeys(organizationId: number, userId: string): Promise<OwnKey[]> {
  const rows = await db
    .select({
      provider: dataExplorerApiKeys.provider,
      active: dataExplorerApiKeys.isActive,
      linkedAt: dataExplorerApiKeys.linkedAt,
      status: dataExplorerApiKeys.lastValidationStatus,
    })
    .from(dataExplorerApiKeys)
    .leftJoin(dataExplorerOrgKeyBlocks, and(eq(dataExplorerOrgKeyBlocks.keyId, dataExplorerApiKeys.id), eq(dataExplorerOrgKeyBlocks.userId, userId)))
    .where(and(ownedBy({ organizationId }), isNull(dataExplorerOrgKeyBlocks.id)));
  return rows.flatMap((row) =>
    isModelProvider(row.provider) ? [{ provider: row.provider, active: row.active, linkedAt: row.linkedAt.toISOString(), status: keyStatus(row.status) }] : [],
  );
}

export type OrgKeyBlock = { provider: string; userId: string; username: string | null };

export async function listOrgKeyBlocks(organizationId: number): Promise<OrgKeyBlock[]> {
  return db
    .select({ provider: dataExplorerApiKeys.provider, userId: dataExplorerOrgKeyBlocks.userId, username: users.username })
    .from(dataExplorerOrgKeyBlocks)
    .innerJoin(dataExplorerApiKeys, eq(dataExplorerApiKeys.id, dataExplorerOrgKeyBlocks.keyId))
    .innerJoin(users, eq(users.id, dataExplorerOrgKeyBlocks.userId))
    .where(ownedBy({ organizationId }))
    .orderBy(users.username);
}

async function orgKeyId(organizationId: number, provider: ModelProvider): Promise<number | null> {
  const [key] = await db
    .select({ id: dataExplorerApiKeys.id })
    .from(dataExplorerApiKeys)
    .where(and(ownedBy({ organizationId }), eq(dataExplorerApiKeys.provider, provider)))
    .limit(1);
  return key?.id ?? null;
}

export async function blockOrgKey(organizationId: number, provider: ModelProvider, userId: string): Promise<"ok" | "notFound" | "duplicate"> {
  const keyId = await orgKeyId(organizationId, provider);
  if (keyId === null) return "notFound";
  const inserted = await db.insert(dataExplorerOrgKeyBlocks).values({ keyId, userId }).onConflictDoNothing().returning({ id: dataExplorerOrgKeyBlocks.id });
  return inserted.length > 0 ? "ok" : "duplicate";
}

export async function unblockOrgKey(organizationId: number, provider: ModelProvider, userId: string): Promise<boolean> {
  const keyId = await orgKeyId(organizationId, provider);
  if (keyId === null) return false;
  const removed = await db
    .delete(dataExplorerOrgKeyBlocks)
    .where(and(eq(dataExplorerOrgKeyBlocks.keyId, keyId), eq(dataExplorerOrgKeyBlocks.userId, userId)))
    .returning({ id: dataExplorerOrgKeyBlocks.id });
  return removed.length > 0;
}

/** Stores a key already accepted by its provider. The first key linked becomes the preferred one. */
export async function saveKey(owner: KeyOwner, credentials: ModelCredentials): Promise<void> {
  // What a call needs besides the key (Infomaniak product id, custom endpoint) travels inside the encrypted value.
  const { apiKey, productId, baseUrl, model } = credentials;
  const keyEncrypted = encrypt(JSON.stringify({ apiKey, productId, baseUrl, model }), SALT);
  const checked = { keyEncrypted, lastValidatedAt: new Date(), lastValidationStatus: "ok" };
  await db.transaction(async (tx) => {
    const [active] = await tx
      .select({ id: dataExplorerApiKeys.id })
      .from(dataExplorerApiKeys)
      .where(and(ownedBy(owner), eq(dataExplorerApiKeys.isActive, true), ne(dataExplorerApiKeys.provider, credentials.provider)))
      .limit(1);
    await tx
      .insert(dataExplorerApiKeys)
      .values({ ...owner, provider: credentials.provider, isActive: !active, ...checked })
      .onConflictDoUpdate({
        target: ["userId" in owner ? dataExplorerApiKeys.userId : dataExplorerApiKeys.organizationId, dataExplorerApiKeys.provider],
        set: { ...checked, linkedAt: new Date() },
      });
  });
}

/** The preferred key is the one preselected, only one at a time. False when there is no key for this provider. */
export async function activateKey(owner: KeyOwner, provider: ModelProvider): Promise<boolean> {
  return db.transaction(async (tx) => {
    const mine = ownedBy(owner);
    const [key] = await tx
      .select({ id: dataExplorerApiKeys.id })
      .from(dataExplorerApiKeys)
      .where(and(mine, eq(dataExplorerApiKeys.provider, provider)))
      .limit(1);
    if (!key) return false;
    await tx.update(dataExplorerApiKeys).set({ isActive: false }).where(mine);
    await tx.update(dataExplorerApiKeys).set({ isActive: true }).where(eq(dataExplorerApiKeys.id, key.id));
    return true;
  });
}

export async function setKeyStatus(owner: KeyOwner, provider: ModelProvider, status: KeyStatus): Promise<void> {
  const changed = or(isNull(dataExplorerApiKeys.lastValidationStatus), ne(dataExplorerApiKeys.lastValidationStatus, status));
  await db
    .update(dataExplorerApiKeys)
    .set({ lastValidationStatus: status, lastValidatedAt: new Date() })
    .where(and(ownedBy(owner), eq(dataExplorerApiKeys.provider, provider), changed));
}

export async function deleteKey(owner: KeyOwner, provider: ModelProvider): Promise<void> {
  await db.delete(dataExplorerApiKeys).where(and(ownedBy(owner), eq(dataExplorerApiKeys.provider, provider)));
}

export async function getKey(owner: KeyOwner, provider: ModelProvider): Promise<ModelCredentials | null> {
  const [row] = await db
    .select({ keyEncrypted: dataExplorerApiKeys.keyEncrypted })
    .from(dataExplorerApiKeys)
    .where(and(ownedBy(owner), eq(dataExplorerApiKeys.provider, provider)))
    .limit(1);
  if (!row) return null;
  const stored = readStored(row.keyEncrypted);
  return stored && { provider, ...stored };
}
