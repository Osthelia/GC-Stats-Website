/**
 * GC-Stats - linked-player-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@osthelia/dashboard-ui/components/card";
import { Button } from "@osthelia/dashboard-ui/components/button";
import type { AdminUserLinkedPlayer } from "@/lib/admin-user-detail";

export async function LinkedPlayerPanel({ players }: { players: AdminUserLinkedPlayer[] }) {
  const t = await getTranslations("admin.users.linkedPlayer");
  const tGame = await getTranslations("game");

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
      </CardHeader>
      <CardContent>
        {players.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("none")}</p>
        ) : (
          players.map((player) => (
            <div key={player.game} className="mb-4 last:mb-0">
              <div className="mb-3 flex items-center justify-between gap-3">
                <span className="text-sm font-medium">
                  {player.handle} <span className="text-xs font-normal text-muted-foreground">({tGame(player.game)})</span>
                </span>
                <Button size="sm" variant="outline" asChild>
                  <Link href={`/admin/${player.game}/players/${player.id}`}>{t("view")}</Link>
                </Button>
              </div>
              <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("currentTeams")}</p>
              {player.currentTeams.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("noCurrentTeam")}</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {player.currentTeams.map((team) => (
                    <Link
                      key={team.id}
                      href={`/admin/${player.game}/teams/${team.id}`}
                      className="rounded-lg border bg-muted px-2 py-1 text-xs font-medium transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-px"
                    >
                      {team.name}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
