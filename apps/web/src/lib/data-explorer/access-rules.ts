/**
 * GC-Stats - data-explorer access-rules
 *
 * Which tier a visitor belongs to and whether the current access mode lets
 * them in. Pure, so that it can be tested.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { AccessMode, ExplorerTier } from "./config-shared";

export type AccessDenial = "signedOut" | "notEnabled" | "closed";

export function explorerTier(who: { signedIn: boolean; staff: boolean; invited: boolean }): ExplorerTier {
  if (!who.signedIn) return "anonymous";
  if (who.staff) return "staff";
  return who.invited ? "api" : "user";
}

/** Null when the tier may use the Data Explorer. Staff always may. */
export function accessDenial(mode: AccessMode, tier: ExplorerTier): AccessDenial | null {
  if (tier === "staff" || mode === "public") return null;
  if (mode === "closed") return "closed";
  if (tier === "anonymous") return "signedOut";
  return mode === "invite" && tier === "user" ? "notEnabled" : null;
}
