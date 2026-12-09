/**
 * GC-Stats - match-outcome
 *
 * Who won and who lost a match, the double forfeit included. No database code, so the client can use it too.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

export function isDoubleForfeit(m: { status: string; isForfeit: boolean; winnerId: number | null }): boolean {
  return m.status === "completed" && m.isForfeit && m.winnerId === null;
}

/**
 * The result of each team in a completed match with both teams set, empty for any other match.
 * A double forfeit is a loss for both.
 */
export function matchResults(m: {
  status: string;
  isForfeit: boolean;
  winnerId: number | null;
  entrantAId: number | null;
  entrantBId: number | null;
}): { entrantId: number; opponentId: number; won: boolean }[] {
  const { entrantAId: a, entrantBId: b } = m;
  if (m.status !== "completed" || a === null || b === null) return [];
  if (isDoubleForfeit(m))
    return [
      { entrantId: a, opponentId: b, won: false },
      { entrantId: b, opponentId: a, won: false },
    ];
  if (m.winnerId === null) return [];
  return [
    { entrantId: a, opponentId: b, won: m.winnerId === a },
    { entrantId: b, opponentId: a, won: m.winnerId === b },
  ];
}
