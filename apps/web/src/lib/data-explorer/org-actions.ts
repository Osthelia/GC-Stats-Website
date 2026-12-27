/**
 * GC-Stats - data-explorer org-actions
 *
 * The management page of an organization's Data Explorer: its keys, who may not
 * use them and its access rules. Owners only.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { adminDb as db } from "@gc-stats/db/client";
import { dataExplorerOrgGrants, organizationAccess, organizationRoles, organizations, users } from "@gc-stats/db";
import { logActivity } from "@/lib/activity-log";
import { requireDashboardOrgOwnerActor } from "@/lib/dashboard-rbac";
import { foldedIlike } from "@/lib/db-search";
import type { UserPickerResult } from "@/lib/user-search";
import {
  activateKey,
  blockOrgKey,
  checkSubmittedKey,
  deleteKey,
  isModelProvider,
  listSubmittedModels,
  saveKey,
  unblockOrgKey,
  type KeyCheckError,
  type ModelListResult,
} from "./keys";
import type { ModelProvider } from "./nl-providers";
import { parseLimits, type LimitErrors } from "./org-rules";
import { logError } from "@/lib/monitoring/log-error";

export type OrgKeyError = KeyCheckError | "notEnabled" | "provider" | "notFound" | "failed";
export type OrgKeyResult = { ok: true } | { ok: false; error: OrgKeyError };

export type OrgBlockError = "required" | "notMember" | "duplicate" | "notFound" | "notEnabled" | "failed";
export type OrgBlockResult = { ok: true } | { ok: false; error: OrgBlockError };

export type OrgGrantTargetError = "required" | "notMember" | "role" | "duplicate" | "notFound" | "notEnabled" | "failed";
export type OrgGrantResult = { ok: true } | { ok: false; target?: OrgGrantTargetError; limits?: LimitErrors };

async function requireManager(organizationId: number): Promise<{ userId: string; enabled: boolean }> {
  const { userId } = await requireDashboardOrgOwnerActor(organizationId);
  const [row] = await db.select({ enabled: organizations.dataExplorerEnabled }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  return { userId, enabled: row?.enabled ?? false };
}

const revalidate = () => revalidatePath("/[locale]/(dashboard)/dashboard/[organizationId]/data-explorer", "page");

const log = (organizationId: number, actorUserId: string, description: string) =>
  logActivity({ subject: "organization", subjectId: organizationId, event: "updated", description, actorUserId });

async function keyAction(
  organizationId: number,
  provider: unknown,
  action: (userId: string, provider: ModelProvider) => Promise<OrgKeyResult>,
): Promise<OrgKeyResult> {
  const { userId, enabled } = await requireManager(organizationId);
  if (!enabled) return { ok: false, error: "notEnabled" };
  if (!isModelProvider(provider)) return { ok: false, error: "provider" };
  try {
    const result = await action(userId, provider);
    if (result.ok) revalidate();
    return result;
  } catch (error) {
    logError("[data-explorer] organization key action failed: %o", error);
    return { ok: false, error: "failed" };
  }
}

export async function saveOrgKey(organizationId: number, provider: unknown, key: unknown, endpoint?: unknown): Promise<OrgKeyResult> {
  return keyAction(organizationId, provider, async (userId, name) => {
    const checked = await checkSubmittedKey(userId, name, key, endpoint);
    if (!checked.ok) return checked;
    await saveKey({ organizationId }, checked.credentials);
    await log(organizationId, userId, `Linked a Data Explorer ${name} key to organization #${organizationId}`);
    return { ok: true };
  });
}

export async function listOrgCustomModels(
  organizationId: number,
  baseUrl: unknown,
  key: unknown,
): Promise<ModelListResult | { ok: false; error: OrgKeyError }> {
  const { userId, enabled } = await requireManager(organizationId);
  if (!enabled) return { ok: false, error: "notEnabled" };
  try {
    return await listSubmittedModels(userId, baseUrl, key);
  } catch (error) {
    logError("[data-explorer] organization model list failed: %o", error);
    return { ok: false, error: "failed" };
  }
}

export async function activateOrgKey(organizationId: number, provider: unknown): Promise<OrgKeyResult> {
  return keyAction(organizationId, provider, async (userId, name) => {
    if (!(await activateKey({ organizationId }, name))) return { ok: false, error: "notFound" };
    await log(organizationId, userId, `Switched the Data Explorer key of organization #${organizationId} to ${name}`);
    return { ok: true };
  });
}

export async function removeOrgKey(organizationId: number, provider: unknown): Promise<OrgKeyResult> {
  return keyAction(organizationId, provider, async (userId, name) => {
    await deleteKey({ organizationId }, name);
    await log(organizationId, userId, `Removed the Data Explorer ${name} key of organization #${organizationId}`);
    return { ok: true };
  });
}

async function blockAction(
  organizationId: number,
  provider: unknown,
  userId: unknown,
  action: (actorUserId: string, provider: ModelProvider, userId: string) => Promise<OrgBlockResult>,
): Promise<OrgBlockResult> {
  const { userId: actorUserId, enabled } = await requireManager(organizationId);
  if (!enabled) return { ok: false, error: "notEnabled" };
  if (!isModelProvider(provider)) return { ok: false, error: "notFound" };
  if (typeof userId !== "string" || !userId) return { ok: false, error: "required" };
  try {
    const result = await action(actorUserId, provider, userId);
    if (result.ok) revalidate();
    return result;
  } catch (error) {
    logError("[data-explorer] organization key block failed: %o", error);
    return { ok: false, error: "failed" };
  }
}

export async function forbidOrgKey(organizationId: number, provider: unknown, userId: unknown): Promise<OrgBlockResult> {
  return blockAction(organizationId, provider, userId, async (actorUserId, name, target) => {
    // The account must belong to this organization: ids come from the client.
    const [member] = await db
      .select({ id: organizationAccess.id })
      .from(organizationAccess)
      .where(and(eq(organizationAccess.organizationId, organizationId), eq(organizationAccess.userId, target)))
      .limit(1);
    if (!member) return { ok: false, error: "notMember" };
    const outcome = await blockOrgKey(organizationId, name, target);
    if (outcome !== "ok") return { ok: false, error: outcome };
    await log(organizationId, actorUserId, `Forbade a member to use the Data Explorer ${name} key of organization #${organizationId}`);
    return { ok: true };
  });
}

export async function allowOrgKey(organizationId: number, provider: unknown, userId: unknown): Promise<OrgBlockResult> {
  return blockAction(organizationId, provider, userId, async (actorUserId, name, target) => {
    if (!(await unblockOrgKey(organizationId, name, target))) return { ok: false, error: "notFound" };
    await log(organizationId, actorUserId, `Allowed a member to use the Data Explorer ${name} key of organization #${organizationId} again`);
    return { ok: true };
  });
}

/** Only accounts with dashboard access to the organization can be given a rule or forbidden a key. */
export async function searchOrgExplorerMembers(organizationId: number, query: string): Promise<UserPickerResult[]> {
  await requireDashboardOrgOwnerActor(organizationId);
  const q = typeof query === "string" ? query.trim().slice(0, 100) : "";
  const inOrg = eq(organizationAccess.organizationId, organizationId);
  const rows = await db
    .select({ id: users.id, username: users.username })
    .from(organizationAccess)
    .innerJoin(users, eq(users.id, organizationAccess.userId))
    .where(q ? and(inOrg, foldedIlike(users.username, q)) : inOrg)
    .orderBy(users.username)
    .limit(8);
  // Email is admin only, never sent to the dashboard.
  return rows.map((row) => ({ ...row, email: null }));
}

export type OrgGrantInput = {
  /** Set to edit a rule: its target does not change. */
  grantId: number | null;
  /** The default rule of every member, with neither userId nor roleId. */
  isDefault: boolean;
  userId: string | null;
  roleId: number | null;
  limits: unknown;
};

export async function saveOrgGrant(organizationId: number, input: OrgGrantInput): Promise<OrgGrantResult> {
  const { userId: actorUserId, enabled } = await requireManager(organizationId);
  if (!enabled) return { ok: false, target: "notEnabled" };

  const parsed = parseLimits(input?.limits);
  const limitErrors = parsed.ok ? undefined : parsed.errors;
  const inOrg = eq(dataExplorerOrgGrants.organizationId, organizationId);

  try {
    if (input?.grantId !== null) {
      const id = Number(input?.grantId);
      if (!Number.isSafeInteger(id)) return { ok: false, target: "notFound" };
      if (!parsed.ok) return { ok: false, limits: limitErrors };
      const updated = await db
        .update(dataExplorerOrgGrants)
        .set({ limits: parsed.limits })
        .where(and(inOrg, eq(dataExplorerOrgGrants.id, id)))
        .returning({ id: dataExplorerOrgGrants.id });
      if (updated.length === 0) return { ok: false, target: "notFound" };
    } else {
      const userId = typeof input.userId === "string" && input.userId ? input.userId : null;
      const roleId = Number.isSafeInteger(input.roleId) ? (input.roleId as number) : null;
      const isDefault = input.isDefault === true;
      // Exactly one target: the default, an account or a role.
      if (Number(isDefault) + Number(userId !== null) + Number(roleId !== null) !== 1) return { ok: false, target: "required", limits: limitErrors };

      // The target must belong to this organization: ids come from the client.
      const [belongs] = isDefault
        ? [true]
        : userId !== null
          ? await db
              .select({ id: organizationAccess.id })
              .from(organizationAccess)
              .where(and(eq(organizationAccess.organizationId, organizationId), eq(organizationAccess.userId, userId)))
              .limit(1)
          : await db
              .select({ id: organizationRoles.id })
              .from(organizationRoles)
              .where(and(eq(organizationRoles.organizationId, organizationId), eq(organizationRoles.id, roleId!)))
              .limit(1);
      if (!belongs) return { ok: false, target: userId !== null ? "notMember" : "role", limits: limitErrors };
      if (!parsed.ok) return { ok: false, limits: limitErrors };

      const inserted = await db
        .insert(dataExplorerOrgGrants)
        .values({ organizationId, userId, roleId, limits: parsed.limits })
        .onConflictDoNothing()
        .returning({ id: dataExplorerOrgGrants.id });
      if (inserted.length === 0) return { ok: false, target: "duplicate" };
    }

    await log(organizationId, actorUserId, `Updated a Data Explorer access rule of organization #${organizationId}`);
    revalidate();
    return { ok: true };
  } catch (error) {
    logError("[data-explorer] organization rule not saved: %o", error);
    return { ok: false, target: "failed" };
  }
}

export async function removeOrgGrant(organizationId: number, grantId: number): Promise<{ ok: boolean }> {
  const { userId, enabled } = await requireManager(organizationId);
  if (!enabled || !Number.isSafeInteger(grantId)) return { ok: false };
  const removed = await db
    .delete(dataExplorerOrgGrants)
    .where(and(eq(dataExplorerOrgGrants.organizationId, organizationId), eq(dataExplorerOrgGrants.id, grantId)))
    .returning({ id: dataExplorerOrgGrants.id });
  if (removed.length === 0) return { ok: false };
  await log(organizationId, userId, `Removed a Data Explorer access rule of organization #${organizationId}`);
  revalidate();
  return { ok: true };
}
