/**
 * GC-Stats - organization-claim
 *
 * Asks Osthelia ID to make the signed in user the owner of an organization without one.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { organizationAccess, organizations } from "@gc-stats/db";
import { ErrorCode, OstheliaError } from "@osthelia/auth/server";
import { ostheliaServer } from "@/lib/osthelia";
import { linkedOrganizationId } from "@/lib/osthelia-organizations";
import { getCurrentUserId } from "@/lib/session";
import { logError } from "@/lib/monitoring/log-error";

export type ClaimField = "proofUrl" | "message";
export type ClaimResult =
  | { ok: true }
  | {
      ok: false;
      fieldErrors?: Partial<Record<ClaimField, "required" | "invalid" | "tooLong">>;
      error?: "signIn" | "alreadyClaimed" | "pending" | "unavailable";
    };

const refusals: Partial<Record<string, "alreadyClaimed" | "pending">> = {
  [ErrorCode.ORGANIZATION_ALREADY_CLAIMED]: "alreadyClaimed",
  [ErrorCode.ORGANIZATION_CLAIM_ALREADY_PENDING]: "pending",
};

function isHttpsUrl(value: string): boolean {
  return URL.canParse(value) && new URL(value).protocol === "https:";
}

export async function claimOrganization(organizationId: number, proofUrl: string, message: string): Promise<ClaimResult> {
  const userId = await getCurrentUserId();
  if (!userId) return { ok: false, error: "signIn" };

  const proof = proofUrl.trim();
  const text = message.trim();
  const fieldErrors: Partial<Record<ClaimField, "required" | "invalid" | "tooLong">> = {};
  if (!proof) fieldErrors.proofUrl = "required";
  else if (proof.length > 2048) fieldErrors.proofUrl = "tooLong";
  else if (!isHttpsUrl(proof)) fieldErrors.proofUrl = "invalid";
  if (text.length > 1000) fieldErrors.message = "tooLong";
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const [organization] = await db
    .select({ id: organizations.id, deletedAt: organizations.ostheliaDeletedAt })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  if (!organization || organization.deletedAt) return { ok: false, error: "unavailable" };
  const [owner] = await db
    .select({ id: organizationAccess.id })
    .from(organizationAccess)
    .where(and(eq(organizationAccess.organizationId, organizationId), eq(organizationAccess.isOwner, true)))
    .limit(1);
  if (owner) return { ok: false, error: "alreadyClaimed" };

  try {
    await ostheliaServer.organizations.claim(await linkedOrganizationId(organizationId), {
      user_id: userId,
      proof_url: proof,
      ...(text && { message: text }),
    });
    return { ok: true };
  } catch (error) {
    const refusal = error instanceof OstheliaError ? refusals[error.code] : undefined;
    if (refusal) return { ok: false, error: refusal };
    logError("[organizations] claim of #%d not sent", organizationId, error);
    return { ok: false, error: "unavailable" };
  }
}
