/**
 * GC-Stats - match-games-panel
 *
 * The games of a League of Legends series, shown where the maps panel sits
 * for Valorant. Each game can be added, edited or deleted by a tournament manager.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia License v1.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Link, useRouter } from "@/i18n/navigation";
import { PlusIcon } from "lucide-react";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { LeagueGameDialog, type LeagueGameEntrant, type LeaguepediaLinkView } from "@/components/admin/league-game-dialog";
import { deleteLeagueGame } from "@/actions/admin-lol-games";
import type { AdminLeagueGameRow, LeagueDraftState } from "@/lib/admin-matches";
import type { LeaguepediaGameOption } from "@/lib/admin-leaguepedia";
import { useGame } from "@/lib/use-game";

export type MatchGameView = AdminLeagueGameRow & { winnerName: string | null };

const DRAFT_BADGE_VARIANTS: Record<LeagueDraftState, "success" | "warning" | "outline"> = { set: "success", unplaced: "warning", none: "outline" };

type PanelTranslations = ReturnType<typeof useTranslations>;

function GameRow({
  game,
  canManage,
  draftHref,
  lineupHref,
  onEdit,
  onDelete,
  t,
}: {
  game: MatchGameView;
  canManage: boolean;
  draftHref: string;
  lineupHref: string;
  onEdit: () => void;
  onDelete: () => void;
  t: PanelTranslations;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 p-3">
      <div className="min-w-0">
        <div className="text-sm font-semibold">{t("gameLabel", { order: game.order })}</div>
        <div className="text-xs text-muted-foreground">{game.winnerName ? t("winnerLabel", { name: game.winnerName }) : t("noWinner")}</div>
        {game.draftImportDiffers && <div className="text-xs font-semibold text-warning">{t("draftDiffers")}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {game.isForfeit && <span className="text-xs font-semibold text-destructive">{t("forfeit")}</span>}
        <Badge variant={game.isCompleted ? "secondary" : "success"}>{game.isCompleted ? t("finished") : t("notFinished")}</Badge>
        {!game.isForfeit && <Badge variant={DRAFT_BADGE_VARIANTS[game.draftState]}>{t(`draftState.${game.draftState}`)}</Badge>}
        {!game.isForfeit && (
          <Button variant="outline" size="sm" asChild>
            <Link href={draftHref}>{t("draftButton")}</Link>
          </Button>
        )}
        {!game.isForfeit && game.source === null && (
          <Button variant="outline" size="sm" asChild>
            <Link href={lineupHref}>{t("lineupButton")}</Link>
          </Button>
        )}
        {canManage && (
          <>
            <Button variant="outline" size="sm" onClick={onEdit}>
              {t("editButton")}
            </Button>
            <Button variant="outline" size="sm" onClick={onDelete} className="text-destructive hover:text-destructive">
              {t("deleteButton")}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

export function MatchGamesPanel({
  tournamentId,
  matchId,
  games,
  entrants,
  leaguepediaGames,
  leaguepediaLink,
  relayAvailable,
  canManage,
}: {
  tournamentId: number;
  matchId: number;
  games: MatchGameView[];
  entrants: LeagueGameEntrant[];
  leaguepediaGames: LeaguepediaGameOption[];
  leaguepediaLink: LeaguepediaLinkView;
  relayAvailable: boolean;
  canManage: boolean;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.matches.games");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<MatchGameView | null>(null);
  const [deleting, setDeleting] = useState<MatchGameView | null>(null);

  function handleDelete() {
    if (!deleting) return;
    const target = deleting;
    startTransition(async () => {
      const result = await deleteLeagueGame(game, tournamentId, matchId, target.id);
      if (!result.ok) {
        toast.error(t("deleteError"));
        return;
      }
      setDeleting(null);
      router.refresh();
      toast.success(t("deleteSuccess"));
      if (result.resultLocked) toast.warning(t("resultLocked"));
      if (result.resultKept) toast.warning(t("resultKept"));
    });
  }

  return (
    <AdminSectionCard
      title={t("heading")}
      description={t("description")}
      actions={
        canManage && (
          <Button onClick={() => setCreating(true)}>
            <PlusIcon />
            {t("createButton")}
          </Button>
        )
      }
    >
      {games.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <div className="flex flex-col gap-2">
          {games.map((g) => (
            <GameRow
              key={g.id}
              game={g}
              canManage={canManage}
              draftHref={`/admin/tournaments/${tournamentId}/matches/${matchId}/games/${g.id}/draft`}
              lineupHref={`/admin/tournaments/${tournamentId}/matches/${matchId}/games/${g.id}/lineup`}
              onEdit={() => setEditing(g)}
              onDelete={() => setDeleting(g)}
              t={t}
            />
          ))}
        </div>
      )}

      <LeagueGameDialog
        tournamentId={tournamentId}
        matchId={matchId}
        entrants={entrants}
        leaguepediaGames={leaguepediaGames}
        leaguepediaLink={leaguepediaLink}
        relayAvailable={relayAvailable}
        editing={editing}
        nextOrder={games.length + 1}
        open={creating || editing !== null}
        onOpenChange={(open) => {
          if (!open) {
            setCreating(false);
            setEditing(null);
          }
        }}
      />

      <AdminConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteTitle")}
        description={t("deleteConfirm", { order: deleting?.order ?? 0 })}
        confirmLabel={t("deleteButton")}
        cancelLabel={t("cancel")}
        onConfirm={handleDelete}
        pending={isPending}
        destructive
      />
    </AdminSectionCard>
  );
}
