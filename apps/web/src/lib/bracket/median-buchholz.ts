/**
 * GC-Stats - median-buchholz
 *
 * Median-Buchholz of a Swiss group's team, worked out from the matches the table counts each time it is shown, so
 * nothing is stored and a changed result is always taken into account. The formula is the bracket engine's
 * (medianBuchholz): the opponents' scores without the best and the worst one.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { medianBuchholz, type HeadToHeadRecord } from "@osthelia/bracket-engine";

/**
 * Median-Buchholz in hundredths, like the stored Buchholz: every opponent's current wins as `winsOf` gives them (a bye
 * or a win against a disqualified team is worth the group's bye weight, so it can be a fraction), counted once per match
 * against that opponent (a rematch counts twice), without the best and the worst opponent. A bye is no opponent, and neither is
 * an opponent `isOpponent` refuses (a disqualified team).
 */
export function buchholzMedianOf(
  meetings: ReadonlyMap<string, HeadToHeadRecord> | undefined,
  winsOf: (entrantId: number) => number,
  isOpponent: (entrantId: number) => boolean = () => true,
): number {
  const opponentWins: number[] = [];
  for (const [opponentId, meeting] of meetings ?? []) {
    if (!isOpponent(Number(opponentId))) continue;
    for (let i = 0; i < meeting.wins + meeting.losses; i++) opponentWins.push(winsOf(Number(opponentId)));
  }
  return Math.round(medianBuchholz(opponentWins) * 100);
}
