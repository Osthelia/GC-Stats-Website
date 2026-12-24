/**
 * GC-Stats - game-search-preview
 *
 * Basic scoreboard and round history of a game found by the search tool.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AgentIcon } from "@/components/match/agent-icon";
import { MatchRoundHistory } from "@/components/match/match-round-history";
import type { MatchSide } from "@/lib/match-page-data";
import type { GamePreview, PreviewTeam } from "@/actions/admin-game-search";

/** The two sides as shown: the entrants once told apart, else the Riot colours. */
export function useGameSides(preview: GamePreview, a: MatchSide | null, b: MatchSide | null): [MatchSide, MatchSide] {
  const t = useTranslations("admin.tournaments.matches.gameSearch");
  const side = (team: PreviewTeam, entrant: MatchSide | null, id: number): MatchSide =>
    preview.sidesKnown && entrant
      ? { ...entrant, entrantId: id }
      : {
          entrantId: id,
          displayName: t(`color.${team.color}`),
          teamId: null,
          isGhost: false,
          shortName: null,
          countryCode: null,
          logoUrl: null,
          logoUrlLight: null,
        };
  return [side(preview.teams[0], a, 1), side(preview.teams[1], b, 2)];
}

export function GameSearchPreview({ preview, sides }: { preview: GamePreview; sides: [MatchSide, MatchSide] }) {
  const t = useTranslations("admin.tournaments.matches.gameSearch");

  return (
    <div className="flex flex-col gap-3">
      {preview.teams.map((team, index) => (
        <div key={team.color} className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  {sides[index]!.displayName} ({team.score})
                </TableHead>
                <TableHead className="text-right">{t("acs")}</TableHead>
                <TableHead className="text-right">{t("kills")}</TableHead>
                <TableHead className="text-right">{t("deaths")}</TableHead>
                <TableHead className="text-right">{t("assists")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {team.players.map((player) => (
                <TableRow key={player.riotId}>
                  <TableCell>
                    <span className="flex items-center gap-2">
                      <AgentIcon agent={player.agent} />
                      <span className="font-medium">{player.handle ?? player.riotId}</span>
                      {player.handle && <span className="text-xs text-muted-foreground">{player.riotId}</span>}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{player.acs}</TableCell>
                  <TableCell className="text-right tabular-nums">{player.kills}</TableCell>
                  <TableCell className="text-right tabular-nums">{player.deaths}</TableCell>
                  <TableCell className="text-right tabular-nums">{player.assists}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ))}
      <MatchRoundHistory rounds={preview.rounds} a={sides[0]} b={sides[1]} />
    </div>
  );
}
