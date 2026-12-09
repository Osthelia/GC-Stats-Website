/**
 * GC-Stats - liquipedia-import-viewer
 *
 * Wraps the bracket viewer of the Liquipedia Match Import page: matches are
 * colored by import status and open the import modal when clicked.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { BracketViewerMatchActionProvider, type BracketViewerMatchTarget } from "@/components/admin/bracket-viewer/bracket-viewer-match-action";
import { LiquipediaMatchImportDialog } from "@/components/admin/liquipedia-match-import-dialog";
import { IMPORT_STATUS_DOT_CLASS, type LiquipediaImportStatus } from "@/lib/liquipedia-import-status-types";
import { cn } from "@/lib/utils";
import { useGame } from "@/lib/use-game";
import { gameHasSeriesGames } from "@gc-stats/db/game";

const LEGEND: LiquipediaImportStatus[] = ["none", "partial", "done"];

export function LiquipediaImportViewer({
  tournamentId,
  statuses,
  children,
}: {
  tournamentId: number;
  statuses: Record<number, LiquipediaImportStatus>;
  children: ReactNode;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.liquipediaImportPage");
  const tLeague = useTranslations("admin.tournaments.liquipediaImportPage.league");
  // League says what "partial" and "done" mean there; "none" is the same for both games.
  const legendText = (status: LiquipediaImportStatus) => (gameHasSeriesGames(game) && status !== "none" ? tLeague(`legend.${status}`) : t(`legend.${status}`));
  const [selected, setSelected] = useState<BracketViewerMatchTarget | null>(null);

  return (
    <BracketViewerMatchActionProvider value={{ statuses, onSelect: setSelected }}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {LEGEND.map((status) => (
          <span key={status} className="flex items-center gap-1.5">
            <span className={cn("size-2.5 rounded-full", IMPORT_STATUS_DOT_CLASS[status])} />
            {legendText(status)}
          </span>
        ))}
      </div>
      {children}
      <LiquipediaMatchImportDialog tournamentId={tournamentId} match={selected} onClose={() => setSelected(null)} />
    </BracketViewerMatchActionProvider>
  );
}
