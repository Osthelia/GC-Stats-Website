/**
 * GC-Stats - bracket-viewer-group-matches
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@osthelia/dashboard-ui/components/card";
import { Segmented } from "@osthelia/dashboard-ui/components/segmented";
import { BracketViewerMatchList } from "@/components/admin/bracket-viewer/bracket-viewer-match-list";
import type { PublicStageContainer } from "@/lib/tournament-bracket-data";

/**
 * Group containers (Swiss, round-robin) of a stage, switched via tabs when
 * there's more than one — same tab pattern as the rest of the bracket
 * viewer, but rendering ONLY the conventional match list, never a standings
 * table or the bracket canvas. Explicit user request (2026-09-14): a
 * standings+match-list version was tried and rejected ("Dégage completement
 * l'affichage robin/swiss"), then match-list-only was confirmed as the
 * actual ask ("Je t'ai dit de mettre UNIQUEMENT la liste des matchs").
 */
export function BracketViewerGroupMatches({ tournamentId, containers }: { tournamentId: number; containers: PublicStageContainer[] }) {
  const [activeId, setActiveId] = useState(containers[0]!.id);
  const active = containers.find((c) => c.id === activeId) ?? containers[0]!;

  return (
    <Card className="gap-3 py-4">
      <CardHeader className="px-4">
        {containers.length > 1 ? (
          <Segmented
            label={containers.map((c) => c.name).join(", ")}
            className="w-fit max-w-full overflow-x-auto"
            value={String(active.id)}
            options={containers.map((c) => ({ value: String(c.id), label: c.name }))}
            onValueChange={(v) => setActiveId(Number(v))}
          />
        ) : (
          <CardTitle>{active.name}</CardTitle>
        )}
      </CardHeader>
      <CardContent className="px-4">
        <BracketViewerMatchList tournamentId={tournamentId} matches={active.matches ?? []} />
      </CardContent>
    </Card>
  );
}
