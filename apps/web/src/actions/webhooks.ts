/**
 * GC-Stats - webhooks
 *
 * Dashboard server actions managing the webhook endpoints of a partner API
 * key: the personal key owner, or a member of the owning organization with
 * the API keys permission. Public keys have no webhooks.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import crypto from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { apiKeys, partnerApiAccounts, valorantTables, webhookDeliveries, webhookEndpoints, ORGANIZATION_PERMISSIONS } from "@gc-stats/db";
import { requireApiKeyActor, requireDashboardOrgActorPermission } from "@/lib/dashboard-rbac";
import { logActivity } from "@/lib/activity-log";
import { decrypt, encrypt } from "@/lib/encryption";
import { sendDeliveryNow, sendTestPing } from "@/lib/webhooks/dispatch";
import { listWebhookRegions } from "@/lib/webhooks/endpoints";
import { getCurrentUserId } from "@/lib/session";
import { DEFAULT_GAME } from "@gc-stats/db/game";
import { searchTeamsQuery } from "@/lib/team-search";
import type { TeamPickerResult } from "@/lib/team-search";
import { isDiscordWebhookUrl, validateWebhookUrl, type WebhookUrlError } from "@/lib/webhooks/url-guard";
import { countOwnerWebhookEndpoints } from "@/lib/webhooks/endpoints";
import { accountOwnerCondition, getPartnerAccount, type ApiKeyOwner } from "@/lib/partner-api/accounts";
import {
  ROSTER_WEBHOOK_EVENT,
  WEBHOOK_KINDS,
  WEBHOOK_LIMITS,
  WEBHOOK_OFFICIAL_FILTERS,
  isWebhookEvent,
  type WebhookEvent,
  type WebhookKeyScope,
  type WebhookKind,
  type WebhookOfficialFilter,
} from "@/lib/webhooks/shared";

export type WebhookEndpointInput = {
  kind: unknown;
  url: unknown;
  description: unknown;
  events: unknown;
  filterRegions: unknown;
  filterTeamIds: unknown;
  filterOfficial: unknown;
};

export type WebhookFieldErrors = Partial<{
  kind: "invalid";
  url: WebhookUrlError | "notDiscord";
  description: "tooLong";
  events: "required" | "invalid";
  filterRegions: "invalid" | "tooMany";
  filterTeamIds: "invalid" | "tooMany" | "unknownTeam";
  filterOfficial: "invalid";
}>;

type ActionError = "notFound" | "tooManyEndpoints" | "invalid" | "keyInactive" | "noPartnerAccess";
export type SaveWebhookResult = { ok: true; secret?: string } | { ok: false; error: ActionError; fieldErrors?: WebhookFieldErrors };
export type WebhookSimpleResult = { ok: true } | { ok: false; error: "notFound" | "noPartnerAccess" };
export type WebhookSecretResult = { ok: true; secret: string } | { ok: false; error: "notFound" };
export type WebhookSendResult =
  { ok: true; delivered: boolean; statusCode: number | null; error: string | null } | { ok: false; error: "notFound" | "busy" | "noPartnerAccess" };

function generateSecret(): string {
  return `whsec_${crypto.randomBytes(32).toString("base64url")}`;
}

const toOwner = (scope: WebhookKeyScope, userId: string): ApiKeyOwner =>
  scope.organizationId != null ? { type: "organization", organizationId: scope.organizationId } : { type: "user", userId };

/** Checks the actor may manage this partner key, throws when not signed in or not allowed. */
async function authorizeKey(scope: WebhookKeyScope): Promise<{ userId: string; keyActive: boolean; partner: boolean } | null> {
  if (!Number.isInteger(scope.apiKeyId) || scope.apiKeyId <= 0) return null;
  const actor =
    scope.organizationId != null
      ? await requireDashboardOrgActorPermission(scope.organizationId, ORGANIZATION_PERMISSIONS.apiKeysManage)
      : await requireApiKeyActor();
  const [key] = await db
    .select({ userId: apiKeys.userId, organizationId: apiKeys.organizationId, kind: apiKeys.kind, isActive: apiKeys.isActive })
    .from(apiKeys)
    .where(and(eq(apiKeys.id, scope.apiKeyId), isNull(apiKeys.deletedAt)))
    .limit(1);
  if (!key || key.kind !== "partner") return null;
  const owned = scope.organizationId != null ? key.organizationId === scope.organizationId : key.userId === actor.userId;
  if (!owned) return null;
  const partner = (await getPartnerAccount(toOwner(scope, actor.userId))) !== null;
  return { userId: actor.userId, keyActive: key.isActive, partner };
}

async function findEndpoint(apiKeyId: number, endpointId: unknown) {
  if (typeof endpointId !== "number" || !Number.isInteger(endpointId) || endpointId <= 0) return null;
  const [row] = await db
    .select({ id: webhookEndpoints.id, kind: webhookEndpoints.kind, url: webhookEndpoints.url, secretEncrypted: webhookEndpoints.secretEncrypted })
    .from(webhookEndpoints)
    .where(and(eq(webhookEndpoints.id, endpointId), eq(webhookEndpoints.apiKeyId, apiKeyId)))
    .limit(1);
  return row ?? null;
}

type ValidEndpoint = {
  kind: WebhookKind;
  url: string;
  description: string | null;
  events: WebhookEvent[];
  filterRegions: string[];
  filterTeamIds: number[];
  filterOfficial: WebhookOfficialFilter;
};

async function validateInput(input: WebhookEndpointInput): Promise<{ ok: true; value: ValidEndpoint } | { ok: false; fieldErrors: WebhookFieldErrors }> {
  const fieldErrors: WebhookFieldErrors = {};

  const kind = (WEBHOOK_KINDS as readonly unknown[]).includes(input.kind) ? (input.kind as WebhookKind) : null;
  if (!kind) fieldErrors.kind = "invalid";

  const url = validateWebhookUrl(input.url);
  if (!url.ok) fieldErrors.url = url.error;
  else if (kind === "discord" && !isDiscordWebhookUrl(url.url)) fieldErrors.url = "notDiscord";

  const description = typeof input.description === "string" ? input.description.trim() : "";
  if (description.length > WEBHOOK_LIMITS.descriptionMaxLength) fieldErrors.description = "tooLong";

  // A Discord endpoint only posts the tweet link of a validated roster change.
  const discord = kind === "discord";
  const events = discord ? [ROSTER_WEBHOOK_EVENT] : Array.isArray(input.events) ? input.events : null;
  if (!events || events.length === 0) fieldErrors.events = "required";
  else if (!events.every(isWebhookEvent)) fieldErrors.events = "invalid";

  const regions = discord ? [] : Array.isArray(input.filterRegions) ? input.filterRegions : null;
  if (!regions || !regions.every((r) => typeof r === "string")) fieldErrors.filterRegions = "invalid";
  else if (regions.length > WEBHOOK_LIMITS.filterRegions) fieldErrors.filterRegions = "tooMany";
  else if (regions.length > 0) {
    const known = new Set(await listWebhookRegions());
    if (!regions.every((r) => known.has(r as string))) fieldErrors.filterRegions = "invalid";
  }

  const teamIds = Array.isArray(input.filterTeamIds) ? input.filterTeamIds : null;
  if (!teamIds || !teamIds.every((id) => typeof id === "number" && Number.isInteger(id) && id > 0)) fieldErrors.filterTeamIds = "invalid";
  else if (teamIds.length > WEBHOOK_LIMITS.filterTeams) fieldErrors.filterTeamIds = "tooMany";
  else if (teamIds.length > 0) {
    const unique = [...new Set(teamIds as number[])];
    const { teams } = valorantTables;
    const found = await db
      .select({ id: teams.id })
      .from(teams)
      .where(and(inArray(teams.id, unique), eq(teams.isGhost, false)));
    if (found.length !== unique.length) fieldErrors.filterTeamIds = "unknownTeam";
  }

  const official = discord ? "all" : input.filterOfficial;
  if (!(WEBHOOK_OFFICIAL_FILTERS as readonly unknown[]).includes(official)) fieldErrors.filterOfficial = "invalid";

  if (Object.keys(fieldErrors).length > 0 || !url.ok || !kind) return { ok: false, fieldErrors };
  return {
    ok: true,
    value: {
      kind,
      url: url.url,
      description: description || null,
      events: [...new Set(events as WebhookEvent[])],
      filterRegions: [...new Set(regions as string[])],
      filterTeamIds: [...new Set(teamIds as number[])],
      filterOfficial: official as WebhookOfficialFilter,
    },
  };
}

export async function createWebhookEndpoint(scope: WebhookKeyScope, input: WebhookEndpointInput): Promise<SaveWebhookResult> {
  const actor = await authorizeKey(scope);
  if (!actor) return { ok: false, error: "notFound" };
  // Deactivating a key deletes its webhooks, none can be added back meanwhile.
  if (!actor.keyActive) return { ok: false, error: "keyInactive" };
  if (!actor.partner) return { ok: false, error: "noPartnerAccess" };

  const validated = await validateInput(input);
  if (!validated.ok) return { ok: false, error: "invalid", fieldErrors: validated.fieldErrors };

  const owner = toOwner(scope, actor.userId);
  const secret = generateSecret();
  const failure = await db.transaction(async (tx): Promise<ActionError | null> => {
    // Locking the account serializes the creations of all its keys, so the cap cannot be exceeded.
    const [account] = await tx.select({ id: partnerApiAccounts.id }).from(partnerApiAccounts).where(accountOwnerCondition(owner)).for("update");
    if (!account) return "noPartnerAccess";
    if ((await countOwnerWebhookEndpoints(owner, tx)) >= WEBHOOK_LIMITS.endpointsPerAccount) return "tooManyEndpoints";

    const [row] = await tx
      .insert(webhookEndpoints)
      .values({ apiKeyId: scope.apiKeyId, ...validated.value, secretEncrypted: encrypt(secret) })
      .returning({ id: webhookEndpoints.id });
    if (!row) throw new Error("webhook endpoint insert returned no row");
    await logActivity(
      {
        subject: "apiKey",
        subjectId: scope.apiKeyId,
        event: "updated",
        description: `Created webhook #${row.id} on API key #${scope.apiKeyId}`,
        actorUserId: actor.userId,
        properties: { section: "webhook", webhookId: row.id },
      },
      tx,
    );
    return null;
  });
  if (failure) return { ok: false, error: failure };
  // A Discord endpoint is not signed, its secret is never used.
  return { ok: true, secret: validated.value.kind === "standard" ? secret : undefined };
}

export async function updateWebhookEndpoint(scope: WebhookKeyScope, endpointId: unknown, input: WebhookEndpointInput): Promise<SaveWebhookResult> {
  const actor = await authorizeKey(scope);
  const endpoint = actor ? await findEndpoint(scope.apiKeyId, endpointId) : null;
  if (!actor || !endpoint) return { ok: false, error: "notFound" };
  if (!actor.partner) return { ok: false, error: "noPartnerAccess" };

  const validated = await validateInput(input);
  if (!validated.ok) return { ok: false, error: "invalid", fieldErrors: validated.fieldErrors };

  // A kind change starts clean: failures counted for the old kind no longer apply, and a Discord endpoint
  // turned standard gets a fresh secret since the old one was never shown.
  const kindChanged = endpoint.kind !== validated.value.kind;
  const secret = kindChanged && validated.value.kind === "standard" ? generateSecret() : null;
  await db
    .update(webhookEndpoints)
    .set({
      ...validated.value,
      ...(kindChanged ? { consecutiveFailures: 0, disabledReason: null } : {}),
      ...(secret ? { secretEncrypted: encrypt(secret) } : {}),
      updatedAt: new Date(),
    })
    .where(eq(webhookEndpoints.id, endpoint.id));
  await logActivity({
    subject: "apiKey",
    subjectId: scope.apiKeyId,
    event: "updated",
    description: `Updated webhook #${endpoint.id} on API key #${scope.apiKeyId}`,
    actorUserId: actor.userId,
    properties: { section: "webhook", webhookId: endpoint.id },
  });
  return { ok: true, secret: secret ?? undefined };
}

export async function setWebhookEndpointActive(scope: WebhookKeyScope, endpointId: unknown, active: unknown): Promise<WebhookSimpleResult> {
  const actor = await authorizeKey(scope);
  const endpoint = actor ? await findEndpoint(scope.apiKeyId, endpointId) : null;
  if (!actor || !endpoint || typeof active !== "boolean") return { ok: false, error: "notFound" };
  if (active && !actor.partner) return { ok: false, error: "noPartnerAccess" };

  await db
    .update(webhookEndpoints)
    .set({ isActive: active, updatedAt: new Date(), ...(active ? { disabledReason: null, consecutiveFailures: 0 } : {}) })
    .where(eq(webhookEndpoints.id, endpoint.id));
  await logActivity({
    subject: "apiKey",
    subjectId: scope.apiKeyId,
    event: "updated",
    description: `${active ? "Enabled" : "Disabled"} webhook #${endpoint.id} on API key #${scope.apiKeyId}`,
    actorUserId: actor.userId,
    properties: { section: "webhook", webhookId: endpoint.id },
  });
  return { ok: true };
}

export async function deleteWebhookEndpoint(scope: WebhookKeyScope, endpointId: unknown): Promise<WebhookSimpleResult> {
  const actor = await authorizeKey(scope);
  const endpoint = actor ? await findEndpoint(scope.apiKeyId, endpointId) : null;
  if (!actor || !endpoint) return { ok: false, error: "notFound" };

  await db.delete(webhookEndpoints).where(eq(webhookEndpoints.id, endpoint.id));
  await logActivity({
    subject: "apiKey",
    subjectId: scope.apiKeyId,
    event: "updated",
    description: `Deleted webhook #${endpoint.id} on API key #${scope.apiKeyId}`,
    actorUserId: actor.userId,
    properties: { section: "webhook", webhookId: endpoint.id },
  });
  return { ok: true };
}

export async function revealWebhookSecret(scope: WebhookKeyScope, endpointId: unknown): Promise<WebhookSecretResult> {
  const actor = await authorizeKey(scope);
  const endpoint = actor ? await findEndpoint(scope.apiKeyId, endpointId) : null;
  if (!actor || !endpoint) return { ok: false, error: "notFound" };
  return { ok: true, secret: decrypt(endpoint.secretEncrypted) };
}

export async function rotateWebhookSecret(scope: WebhookKeyScope, endpointId: unknown): Promise<WebhookSecretResult> {
  const actor = await authorizeKey(scope);
  const endpoint = actor ? await findEndpoint(scope.apiKeyId, endpointId) : null;
  if (!actor || !endpoint) return { ok: false, error: "notFound" };

  const secret = generateSecret();
  await db
    .update(webhookEndpoints)
    .set({ secretEncrypted: encrypt(secret), updatedAt: new Date() })
    .where(eq(webhookEndpoints.id, endpoint.id));
  await logActivity({
    subject: "apiKey",
    subjectId: scope.apiKeyId,
    event: "updated",
    description: `Rotated the secret of webhook #${endpoint.id}`,
    actorUserId: actor.userId,
    properties: { section: "webhook", webhookId: endpoint.id },
  });
  return { ok: true, secret };
}

/** Sends a `ping` event right away, a failed test is not retried. */
export async function sendWebhookTest(scope: WebhookKeyScope, endpointId: unknown): Promise<WebhookSendResult> {
  const actor = await authorizeKey(scope);
  const endpoint = actor ? await findEndpoint(scope.apiKeyId, endpointId) : null;
  if (!actor || !endpoint) return { ok: false, error: "notFound" };
  if (!actor.partner) return { ok: false, error: "noPartnerAccess" };

  const payload = { event: "ping", occurred_at: new Date().toISOString(), data: { webhook_id: endpoint.id, message: "GC Stats webhook test" } };
  const result = await sendTestPing(endpoint.id, payload);
  if (!result) return { ok: false, error: "busy" };
  return { ok: true, delivered: result.ok, statusCode: result.statusCode, error: result.error };
}

export async function redeliverWebhook(scope: WebhookKeyScope, deliveryId: unknown): Promise<WebhookSendResult> {
  const actor = await authorizeKey(scope);
  if (!actor || typeof deliveryId !== "number" || !Number.isInteger(deliveryId)) return { ok: false, error: "notFound" };
  const [owned] = await db
    .select({ id: webhookDeliveries.id })
    .from(webhookDeliveries)
    .innerJoin(webhookEndpoints, eq(webhookEndpoints.id, webhookDeliveries.endpointId))
    .where(and(eq(webhookDeliveries.id, deliveryId), eq(webhookEndpoints.apiKeyId, scope.apiKeyId)))
    .limit(1);
  if (!owned) return { ok: false, error: "notFound" };
  if (!actor.partner) return { ok: false, error: "noPartnerAccess" };

  const result = await sendDeliveryNow(owned.id);
  if (!result) return { ok: false, error: "busy" };
  return { ok: true, delivered: result.ok, statusCode: result.statusCode, error: result.error };
}

/** Team filter picker: public teams only, any signed in user. */
export async function searchWebhookTeams(query: string): Promise<TeamPickerResult[]> {
  if (!(await getCurrentUserId())) return [];
  return searchTeamsQuery(DEFAULT_GAME, typeof query === "string" ? query.slice(0, 100) : "");
}
