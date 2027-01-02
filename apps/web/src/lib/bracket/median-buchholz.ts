/**
 * GC-Stats - median-buchholz
 *
 * Buchholz and Median-Buchholz of a Swiss group's team, worked out from the matches the table counts each time it is
 * shown, so a changed result is always taken into account. Buchholz is the sum of the opponents' scores, Median-Buchholz
 * the bracket engine's (medianBuchholz): the same scores without the best and the worst one.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { medianBuchholz, type HeadToHeadRecord } from "@osthelia/bracket-engine";

type Meetings = ReadonlyMap<string, HeadToHeadRecord> | undefined;

/**
 * The score of every opponent faced: their current wins as `winsOf` gives them (a bye or a win against a disqualified
 * team is worth the group's bye weight, so it can be a fraction), once per match against that opponent (a rematch counts
 * twice). A bye is no opponent, and neither is an opponent `isOpponent` refuses (a disqualified team).
 */
function opponentScores(meetings: Meetings, winsOf: (entrantId: number) => number, isOpponent: (entrantId: number) => boolean): number[] {
  const scores: number[] = [];
  for (const [opponentId, meeting] of meetings ?? []) {
    if (!isOpponent(Number(opponentId))) continue;
    for (let i = 0; i < meeting.wins + meeting.losses; i++) scores.push(winsOf(Number(opponentId)));
  }
  return scores;
}

/** Buchholz in hundredths: the sum of the opponents' scores (see `opponentScores`). */
export function buchholzOf(meetings: Meetings, winsOf: (entrantId: number) => number, isOpponent: (entrantId: number) => boolean = () => true): number {
  return Math.round(opponentScores(meetings, winsOf, isOpponent).reduce((sum, score) => sum + score, 0) * 100);
}

/** Median-Buchholz in hundredths: the opponents' scores (see `opponentScores`) without the best and the worst one. */
export function buchholzMedianOf(meetings: Meetings, winsOf: (entrantId: number) => number, isOpponent: (entrantId: number) => boolean = () => true): number {
  return Math.round(medianBuchholz(opponentScores(meetings, winsOf, isOpponent)) * 100);
}
