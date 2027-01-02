/**
 * GC-Stats - bracket-container-label-node
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import type { NodeProps } from "@xyflow/react";
import { BRACKET_MATCH_NODE_WIDTH } from "@/components/tournament/bracket-match-node";

export type BracketContainerLabelNodeData = { name: string };

export const BRACKET_CONTAINER_LABEL_HEIGHT = 16;

/** Container name above its first matches, shown when a canvas holds several containers. */
export function BracketContainerLabelNode({ data }: NodeProps & { data: BracketContainerLabelNodeData }) {
  return (
    <div
      title={data.name}
      className="truncate text-xs font-semibold text-neutral-400"
      style={{ width: BRACKET_MATCH_NODE_WIDTH, lineHeight: `${BRACKET_CONTAINER_LABEL_HEIGHT}px` }}
    >
      {data.name}
    </div>
  );
}
