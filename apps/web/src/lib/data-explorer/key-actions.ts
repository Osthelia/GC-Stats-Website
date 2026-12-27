/**
 * GC-Stats - data-explorer key-actions
 *
 * The settings page of a user's own model keys.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUserId } from "@/lib/session";
import { getExplorerAccess } from "./access";
import { activateKey, checkSubmittedKey, deleteKey, isModelProvider, listSubmittedModels, saveKey, type KeyCheckError, type ModelListResult } from "./keys";
import type { ModelProvider } from "./nl-providers";
import { logError } from "@/lib/monitoring/log-error";

export type KeyActionError = "signedOut" | "notEnabled" | "sanctioned" | "closed" | "failed" | "provider" | "notFound" | KeyCheckError;
export type KeyActionResult = { ok: true } | { ok: false; error: KeyActionError };

async function run(provider: unknown, action: (userId: string, provider: ModelProvider) => Promise<KeyActionResult>): Promise<KeyActionResult> {
  const access = await getExplorerAccess();
  if (!access.ok) return { ok: false, error: access.reason };
  return runAs(access.userId, provider, action);
}

async function runAs(
  userId: string | null,
  provider: unknown,
  action: (userId: string, provider: ModelProvider) => Promise<KeyActionResult>,
): Promise<KeyActionResult> {
  if (!userId) return { ok: false, error: "signedOut" };
  if (!isModelProvider(provider)) return { ok: false, error: "provider" };
  try {
    const result = await action(userId, provider);
    if (result.ok) revalidatePath("/[locale]/(site)/settings/data-explorer", "page");
    return result;
  } catch (error) {
    logError("[data-explorer] key action failed: %o", error);
    return { ok: false, error: "failed" };
  }
}

export async function saveModelKey(provider: unknown, key: unknown, endpoint?: unknown): Promise<KeyActionResult> {
  return run(provider, async (userId, name) => {
    const checked = await checkSubmittedKey(userId, name, key, endpoint);
    if (!checked.ok) return checked;
    await saveKey({ userId }, checked.credentials);
    return { ok: true };
  });
}

export async function listCustomModels(baseUrl: unknown, key: unknown): Promise<ModelListResult | { ok: false; error: KeyActionError }> {
  const access = await getExplorerAccess();
  if (!access.ok) return { ok: false, error: access.reason };
  if (!access.userId) return { ok: false, error: "signedOut" };
  try {
    return await listSubmittedModels(access.userId, baseUrl, key);
  } catch (error) {
    logError("[data-explorer] model list failed: %o", error);
    return { ok: false, error: "failed" };
  }
}

export async function activateModelKey(provider: unknown): Promise<KeyActionResult> {
  return run(provider, async (userId, name) => ((await activateKey({ userId }, name)) ? { ok: true } : { ok: false, error: "notFound" }));
}

/** Open to any signed in owner, even when the Data Explorer is closed to them: they can always take their secret back. */
export async function removeModelKey(provider: unknown): Promise<KeyActionResult> {
  return runAs(await getCurrentUserId(), provider, async (userId, name) => {
    await deleteKey({ userId }, name);
    return { ok: true };
  });
}
