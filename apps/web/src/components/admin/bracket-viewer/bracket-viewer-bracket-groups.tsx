/**
 * GC-Stats - bracket-viewer-bracket-groups
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import { Segmented } from "@osthelia/dashboard-ui/components/segmented";
import { BracketViewerCanvas } from "@/components/admin/bracket-viewer/bracket-viewer-canvas";
import type { BracketContainerGroup } from "@/lib/bracket-group-containers";
import type { PublicStageContainer } from "@/lib/tournament-bracket-data";

/**
 * Switches between a stage's independent physical brackets (e.g. Group A-H,
 * each its own double-elim) — mirrors BracketViewerStandingsTabs' tab
 * pattern, but for bracket canvases instead of a standings table. Only
 * rendered when `groupBracketContainers` finds more than one group; a
 * single group keeps using a plain BracketViewerCanvas directly (see
 * BracketViewerPanel). See `lib/bracket-group-containers.ts` for why groups
 * are detected by container name rather than bracket_edges connectivity.
 */
export function BracketViewerBracketGroups({
  tournamentId,
  groups,
  tbdLabel,
}: {
  tournamentId: number;
  groups: BracketContainerGroup<PublicStageContainer>[];
  tbdLabel: string;
}) {
  const [activeKey, setActiveKey] = useState(groups[0]!.key);
  const active = groups.find((g) => g.key === activeKey) ?? groups[0]!;

  return (
    <div className="flex flex-col gap-3">
      <Segmented
        label={groups.map((g) => g.label).join(", ")}
        className="w-fit max-w-full overflow-x-auto"
        value={active.key}
        options={groups.map((g) => ({ value: g.key, label: g.label }))}
        onValueChange={setActiveKey}
      />

      <BracketViewerCanvas key={active.key} tournamentId={tournamentId} containers={active.containers} tbdLabel={tbdLabel} />
    </div>
  );
}
