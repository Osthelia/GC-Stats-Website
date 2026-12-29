/**
 * GC-Stats - match-score-format
 *
 * A stored score of -1 is the forfeit sentinel (loser side, derived
 * server-side). When that side has no entrant at all though, there was
 * never an opponent to forfeit against: it's an unfilled bracket slot
 * that auto-advances the other side, i.e. a bye, not a forfeit.
 *
 * When every game of the match was forfeited, its score reads W - FF, see
 * forfeit-winner.ts for how that winner is found.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */
export function formatSideScore(score: number | null, entrantId: number | null, forfeitWinnerId: number | null = null): string {
  const forfeit = forfeitLabel(entrantId, forfeitWinnerId);
  if (forfeit !== null) return forfeit;
  if (score == null) return "-";
  if (score === -1) return entrantId == null ? "BYE" : "FF";
  return String(score);
}

/** W or FF for a side of a match whose games were all forfeited, null for any other match. */
export function forfeitLabel(entrantId: number | null, forfeitWinnerId: number | null): "W" | "FF" | null {
  if (entrantId === null || forfeitWinnerId === null) return null;
  return entrantId === forfeitWinnerId ? "W" : "FF";
}
