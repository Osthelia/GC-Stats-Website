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
import { getExplorerAccess } from "./access";
import { activateKey, checkSubmittedKey, deleteKey, isModelProvider, saveKey } from "./keys";

export type KeyActionError =
  | "signedOut" | "notEnabled" | "sanctioned" | "rateLimited" | "failed"
  | "provider" | "email" | "required" | "format" | "rejected" | "noProduct" | "unreachable" | "notFound";
export type KeyActionResult = { ok: true } | { ok: false; error: KeyActionError };

async function run(provider: unknown, action: (userId: string, provider: "infomaniak" | "anthropic" | "openai") => Promise<KeyActionResult>): Promise<KeyActionResult> {
  const access = await getExplorerAccess();
  if (!access.ok) return { ok: false, error: access.reason };
  if (!isModelProvider(provider)) return { ok: false, error: "provider" };
  try {
    const result = await action(access.userId, provider);
    if (result.ok) revalidatePath("/[locale]/(site)/settings/data-explorer", "page");
    return result;
  } catch (error) {
    console.error("[data-explorer] key action failed: %o", error);
    return { ok: false, error: "failed" };
  }
}

export async function saveModelKey(provider: unknown, key: unknown): Promise<KeyActionResult> {
  return run(provider, async (userId, name) => {
    const checked = await checkSubmittedKey(userId, name, key);
    if (!checked.ok) return checked;
    await saveKey({ userId }, checked.credentials);
    return { ok: true };
  });
}

export async function activateModelKey(provider: unknown): Promise<KeyActionResult> {
  return run(provider, async (userId, name) => ((await activateKey({ userId }, name)) ? { ok: true } : { ok: false, error: "notFound" }));
}

export async function removeModelKey(provider: unknown): Promise<KeyActionResult> {
  return run(provider, async (userId, name) => {
    await deleteKey({ userId }, name);
    return { ok: true };
  });
}
