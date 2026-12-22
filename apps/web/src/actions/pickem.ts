/**
 * GC-Stats - pickem
 *
 * Public-facing server actions for pick'em: submitting stage picks and
 * creating/joining prediction groups with a generated join code.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { gameTables } from "@gc-stats/db";
import { getSession } from "@/lib/session";
import { checkRateLimit } from "@/lib/rate-limit";
import { saveStagePicks, saveGroupMatchPick, type SavePicksInput } from "@/lib/pickem/pickem-data";
import type { GameSlug } from "@gc-stats/db/game";

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function requireUserId(): Promise<string> {
  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) throw new Error("Not authenticated");
  return userId;
}

const GROUP_NAME_MAX_LENGTH = 100;
const JOIN_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I, avoids ambiguous codes

function generateJoinCode(): string {
  let code = "";
  for (let i = 0; i < 6; i++) {
    const idx = crypto.randomInt(JOIN_CODE_ALPHABET.length);
    code += JOIN_CODE_ALPHABET[idx];
  }
  return code;
}

export async function submitStagePicks(game: GameSlug, stageId: number, input: SavePicksInput): Promise<ActionResult> {
  const userId = await requireUserId();
  const result = await saveStagePicks(game, userId, stageId, input);
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true };
}

// Group match picks save on every click, generous for a user clicking through a round, tight for a script.
const PICK_WINDOW_MS = 60_000;
const PICK_MAX_ATTEMPTS = 60;

export async function submitGroupMatchPick(game: GameSlug, stageId: number, matchId: number, entrantId: number | null): Promise<ActionResult> {
  const userId = await requireUserId();
  if (!(await checkRateLimit(`pickem-pick:${userId}`, PICK_WINDOW_MS, PICK_MAX_ATTEMPTS))) return { ok: false, error: "tooManyAttempts" };
  if (!Number.isInteger(stageId) || !Number.isInteger(matchId)) return { ok: false, error: "matchNotFound" };
  if (entrantId !== null && !Number.isInteger(entrantId)) return { ok: false, error: "invalidPick" };
  const result = await saveGroupMatchPick(game, userId, stageId, matchId, entrantId);
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true };
}

export type CreateGroupResult = ActionResult<{ id: number; joinCode: string }>;

export async function createPickemGroup(game: GameSlug, tournamentId: number, name: string): Promise<CreateGroupResult> {
  const { pickemGroups, pickemGroupMembers, tournaments } = gameTables(game);
  const userId = await requireUserId();

  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "nameRequired" };
  if (trimmed.length > GROUP_NAME_MAX_LENGTH) return { ok: false, error: "nameTooLong" };

  const [tournament] = await db.select({ id: tournaments.id }).from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
  if (!tournament) return { ok: false, error: "tournamentNotFound" };

  let joinCode = generateJoinCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    const [existing] = await db.select({ id: pickemGroups.id }).from(pickemGroups).where(eq(pickemGroups.joinCode, joinCode)).limit(1);
    if (!existing) break;
    joinCode = generateJoinCode();
  }

  const [created] = await db.insert(pickemGroups).values({ tournamentId, name: trimmed, ownerUserId: userId, joinCode }).returning({ id: pickemGroups.id });
  if (!created) throw new Error("Insert returned no row");

  await db.insert(pickemGroupMembers).values({ groupId: created.id, userId });

  return { ok: true, id: created.id, joinCode };
}

const JOIN_WINDOW_MS = 10 * 60_000;
const JOIN_MAX_ATTEMPTS = 10;

export type JoinGroupResult = ActionResult<{ groupId: number }>;

export async function joinPickemGroupByCode(game: GameSlug, code: string): Promise<JoinGroupResult> {
  const { pickemGroups, pickemGroupMembers } = gameTables(game);
  const userId = await requireUserId();

  const normalized = code.trim().toUpperCase();
  if (!normalized) return { ok: false, error: "codeRequired" };

  // Codes are short: cap guesses so private groups can't be enumerated.
  if (!(await checkRateLimit(`pickem-join:${userId}`, JOIN_WINDOW_MS, JOIN_MAX_ATTEMPTS))) return { ok: false, error: "tooManyAttempts" };

  const [group] = await db.select({ id: pickemGroups.id }).from(pickemGroups).where(eq(pickemGroups.joinCode, normalized)).limit(1);
  if (!group) return { ok: false, error: "codeNotFound" };

  const [existing] = await db
    .select({ id: pickemGroupMembers.id })
    .from(pickemGroupMembers)
    .where(and(eq(pickemGroupMembers.groupId, group.id), eq(pickemGroupMembers.userId, userId)))
    .limit(1);
  if (existing) return { ok: false, error: "alreadyMember" };

  await db.insert(pickemGroupMembers).values({ groupId: group.id, userId });
  return { ok: true, groupId: group.id };
}

export async function leavePickemGroup(game: GameSlug, groupId: number): Promise<ActionResult> {
  const { pickemGroups, pickemGroupMembers } = gameTables(game);
  const userId = await requireUserId();

  const [group] = await db.select({ ownerUserId: pickemGroups.ownerUserId }).from(pickemGroups).where(eq(pickemGroups.id, groupId)).limit(1);
  if (!group) return { ok: false, error: "notFound" };
  if (group.ownerUserId === userId) return { ok: false, error: "ownerCannotLeave" };

  await db.delete(pickemGroupMembers).where(and(eq(pickemGroupMembers.groupId, groupId), eq(pickemGroupMembers.userId, userId)));
  return { ok: true };
}

async function requireGroupOwner(game: GameSlug, groupId: number, userId: string): Promise<ActionResult<{ stageIds: number[] }>> {
  const { pickemGroups, stages } = gameTables(game);
  const [group] = await db
    .select({ ownerUserId: pickemGroups.ownerUserId, tournamentId: pickemGroups.tournamentId })
    .from(pickemGroups)
    .where(eq(pickemGroups.id, groupId))
    .limit(1);
  if (!group) return { ok: false, error: "notFound" };
  if (group.ownerUserId !== userId) return { ok: false, error: "forbidden" };
  const stageRows = await db.select({ id: stages.id }).from(stages).where(eq(stages.tournamentId, group.tournamentId));
  return { ok: true, stageIds: stageRows.map((s) => s.id) };
}

export async function setGroupScoringMode(game: GameSlug, groupId: number, mode: "default" | "custom"): Promise<ActionResult> {
  const { pickemGroups } = gameTables(game);
  const userId = await requireUserId();
  const check = await requireGroupOwner(game, groupId, userId);
  if (!check.ok) return check;

  await db.update(pickemGroups).set({ scoringMode: mode }).where(eq(pickemGroups.id, groupId));
  return { ok: true };
}

export type GroupPhasePointsInput = {
  teamCorrectPoints: number;
  outcomeCorrectPoints: number;
  advancementPerRoundPoints: number;
  standingRankPoints: number;
  groupMatchPoints: number;
};
export type GroupPhasePointsFieldErrors = Partial<Record<keyof GroupPhasePointsInput, string>>;
export type SetGroupPhasePointsResult = { ok: true } | { ok: false; fieldErrors: GroupPhasePointsFieldErrors } | { ok: false; error: string };

function validatePhasePoints(input: GroupPhasePointsInput, saved: GroupPhasePointsInput | null): GroupPhasePointsFieldErrors {
  const fieldErrors: GroupPhasePointsFieldErrors = {};
  for (const key of Object.keys(input) as (keyof GroupPhasePointsInput)[]) {
    const value = input[key];
    if (!Number.isInteger(value) || value < 0 || value > 1000) fieldErrors[key] = "invalid";
  }
  // A correct winner pays half on a wrong opponent, these must stay even. An odd value saved before the rule is kept as is.
  for (const key of ["outcomeCorrectPoints", "advancementPerRoundPoints"] as const) {
    if (!fieldErrors[key] && input[key] % 2 !== 0 && input[key] !== saved?.[key]) fieldErrors[key] = "notEven";
  }
  return fieldErrors;
}

export async function setGroupPhasePoints(game: GameSlug, groupId: number, stageId: number, input: GroupPhasePointsInput): Promise<SetGroupPhasePointsResult> {
  const { pickemGroupPhasePoints } = gameTables(game);
  const userId = await requireUserId();
  const check = await requireGroupOwner(game, groupId, userId);
  if (!check.ok) return { ok: false, error: check.error };
  if (!check.stageIds.includes(stageId)) return { ok: false, error: "stageNotInTournament" };

  const points: GroupPhasePointsInput = {
    teamCorrectPoints: input.teamCorrectPoints,
    outcomeCorrectPoints: input.outcomeCorrectPoints,
    advancementPerRoundPoints: input.advancementPerRoundPoints,
    standingRankPoints: input.standingRankPoints,
    groupMatchPoints: input.groupMatchPoints,
  };
  const [saved] = await db
    .select({
      teamCorrectPoints: pickemGroupPhasePoints.teamCorrectPoints,
      outcomeCorrectPoints: pickemGroupPhasePoints.outcomeCorrectPoints,
      advancementPerRoundPoints: pickemGroupPhasePoints.advancementPerRoundPoints,
      standingRankPoints: pickemGroupPhasePoints.standingRankPoints,
      groupMatchPoints: pickemGroupPhasePoints.groupMatchPoints,
    })
    .from(pickemGroupPhasePoints)
    .where(and(eq(pickemGroupPhasePoints.groupId, groupId), eq(pickemGroupPhasePoints.stageId, stageId)))
    .limit(1);
  const fieldErrors = validatePhasePoints(points, saved ?? null);
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  await db
    .insert(pickemGroupPhasePoints)
    .values({ groupId, stageId, ...points })
    .onConflictDoUpdate({ target: [pickemGroupPhasePoints.groupId, pickemGroupPhasePoints.stageId], set: points });

  return { ok: true };
}
