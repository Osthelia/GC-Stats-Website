/**
 * GC-Stats - review
 *
 * Validation and status transitions of a reviewed signal. Pure, the server
 * action only loads the signal and writes the resulting patch.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { REVIEW_NOTE_MAX_LENGTH, X_HANDLE_RE, type SignalStatus, type Stage, type Verdict } from "./constants";

export type ReviewInput =
  | { action: "team_edited" }
  | { action: "ignored" }
  | { action: "marked_not_roster" }
  | { action: "reported_missed"; reviewNote: string };

export type ReviewableSignal = { stage: Stage; verdict: Verdict | null; status: SignalStatus };

export type ReviewPatch = { status: SignalStatus; reviewTopic: null; reviewNote: string | null };

export type ReviewError = "invalidState" | "noteTooLong";
export type ReviewPlan = { ok: true; patch: ReviewPatch } | { ok: false; error: ReviewError; field?: "reviewNote" };

/** Roster and unsure tweets can be edited, ignored or declared not roster, only audit tweets can be reported missed. */
export function planReview(signal: ReviewableSignal, input: ReviewInput): ReviewPlan {
  if (signal.status !== "pending") return { ok: false, error: "invalidState" };

  const inAudit = signal.verdict === "not_roster" || signal.stage === "excluded" || signal.stage === "error";
  const rawNote: unknown = (input as { reviewNote?: unknown }).reviewNote;
  const note = typeof rawNote === "string" ? rawNote.trim() : "";

  switch (input.action) {
    case "team_edited":
    case "ignored":
    case "marked_not_roster": {
      if (signal.verdict !== "roster" && signal.verdict !== "unsure") return { ok: false, error: "invalidState" };
      return { ok: true, patch: { status: input.action, reviewTopic: null, reviewNote: null } };
    }
    case "reported_missed": {
      if (!inAudit) return { ok: false, error: "invalidState" };
      if (note.length > REVIEW_NOTE_MAX_LENGTH) return { ok: false, error: "noteTooLong", field: "reviewNote" };
      return { ok: true, patch: { status: "reported_missed", reviewTopic: null, reviewNote: note || null } };
    }
    default:
      return { ok: false, error: "invalidState" };
  }
}

/** x.com paths that look like a profile URL but are not one. */
export const RESERVED_X_ROUTES = new Set([
  "home",
  "i",
  "intent",
  "search",
  "explore",
  "settings",
  "notifications",
  "messages",
  "share",
  "hashtag",
  "login",
  "signup",
  "compose",
  "tos",
  "privacy",
]);

/**
 * Postgres and JS compatible pattern of the X handle of a profile link, to run on a lower case value. The host
 * is anchored and the handle must end its path segment, so a longer name is never cut into another account.
 */
export const PLAYER_HANDLE_PATTERN = "^(?:https?://)?(?:www\\.|mobile\\.)?(?:x|twitter)\\.com/(?:#!/)?@?([a-z0-9_]{1,15})(?:[/?#]|$)";

/** JS twin of the SQL extraction of the handle of a player profile link, `null` when there is none. */
export function extractProfileHandle(link: string): string | null {
  const handle = link.trim().toLowerCase().match(new RegExp(PLAYER_HANDLE_PATTERN))?.[1];
  return handle && !RESERVED_X_ROUTES.has(handle) ? handle : null;
}

export type HandleResult = { ok: true; handle: string } | { ok: false; error: "handleRequired" | "handleInvalid" };

/** Accepts "@handle", "handle" or an x.com / twitter.com profile URL. */
export function normalizeXHandle(input: unknown): HandleResult {
  if (typeof input !== "string") return { ok: false, error: "handleRequired" };
  let value = input.trim();
  if (!value) return { ok: false, error: "handleRequired" };
  const url = value.match(/^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/([^/?#]+)/i);
  if (url?.[1]) value = url[1];
  value = value.replace(/^@/, "");
  if (!X_HANDLE_RE.test(value) || RESERVED_X_ROUTES.has(value.toLowerCase())) return { ok: false, error: "handleInvalid" };
  return { ok: true, handle: value.toLowerCase() };
}
