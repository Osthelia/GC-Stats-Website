/**
 * GC-Stats - match-score-tile
 *
 * Score of a match or a map, shown in the media slot of the admin page headers.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { formatSideScore } from "@/lib/match-score-format";

export function MatchScoreTile({
  a,
  b,
  entrantAId,
  entrantBId,
  forfeitWinnerId,
}: {
  a: number;
  b: number;
  entrantAId: number | null;
  entrantBId: number | null;
  forfeitWinnerId: number | null;
}) {
  return (
    <div className="flex size-24 items-center justify-center gap-2 rounded-xl border border-border/60 bg-muted/40 text-2xl font-black tabular-nums md:size-28">
      <span>{formatSideScore(a, entrantAId, forfeitWinnerId)}</span>
      <span className="text-muted-foreground">-</span>
      <span>{formatSideScore(b, entrantBId, forfeitWinnerId)}</span>
    </div>
  );
}
