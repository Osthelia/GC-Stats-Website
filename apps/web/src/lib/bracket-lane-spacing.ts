/**
 * GC-Stats - bracket-lane-spacing
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

type Position = { x: number; y: number };

/**
 * Makes room for what hangs below some matches (`extraBelow`, in px), only in
 * the lanes that need it: a lane is stretched just enough that nothing
 * reaches the next match of the same column. Lanes with enough space already
 * keep their spacing and only move down. The whole lane is stretched evenly,
 * so matches stay centered between the ones feeding them.
 */
export function spaceOutLanes(
  layout: { positions: Map<string, Position>; laneOffsetY: Map<number, number> },
  matchLane: Map<string, number | undefined>,
  extraBelow: Map<string, number>,
  { rowHeight, laneGap }: { rowHeight: number; laneGap: number },
): { positions: Map<string, Position>; laneOffsetY: Map<number, number>; totalHeight: number } {
  const positions = new Map<string, Position>();
  const laneOffsetY = new Map<number, number>();
  let totalHeight = 0;

  for (const [lane, oldOffset] of [...layout.laneOffsetY].sort(([a], [b]) => a - b)) {
    const matches = [...layout.positions].filter(([id]) => matchLane.get(id) === lane).map(([id, pos]) => ({ id, x: pos.x, y: pos.y - oldOffset }));

    let scale = 1;
    for (const m of matches) {
      const extra = extraBelow.get(m.id);
      if (extra === undefined) continue;
      const nextY = Math.min(...matches.filter((other) => other.x === m.x && other.y > m.y).map((other) => other.y));
      scale = Math.max(scale, (rowHeight + extra) / (nextY - m.y));
    }

    laneOffsetY.set(lane, totalHeight);
    let laneHeight = rowHeight;
    for (const m of matches) {
      const y = m.y * scale;
      positions.set(m.id, { x: m.x, y: totalHeight + y });
      laneHeight = Math.max(laneHeight, y + rowHeight + (extraBelow.get(m.id) ?? 0));
    }
    totalHeight += laneHeight + laneGap;
  }

  return { positions, laneOffsetY, totalHeight };
}
