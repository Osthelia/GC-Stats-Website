/**
 * GC-Stats - player-game-switcher
 *
 * Valorant / League of Legends switch of a player page: one person, one profile per game. A game
 * where the person has a profile opens it, a game without one adds the profile first.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PlusIcon } from "lucide-react";
import { GAMES, GAME_INFO, type GameSlug } from "@gc-stats/db/game";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { Link, useRouter } from "@/i18n/navigation";
import { GAME_COLOR } from "@/components/admin/admin-game-switcher";
import { adminTabClassName } from "@/components/admin/admin-link-tabs";
import { GameMark } from "@/components/game-switch-tabs";
import { addPlayerToGame } from "@/actions/admin-players";
import { withGame } from "@/lib/game-href";
import { cn } from "@/lib/utils";

export function PlayerGameSwitcher({
  playerId,
  playerHandle,
  currentGame,
  games,
  canAdd,
}: {
  playerId: number;
  playerHandle: string;
  currentGame: GameSlug;
  /** Games the person has a profile in. */
  games: readonly GameSlug[];
  canAdd: boolean;
}) {
  const t = useTranslations("admin.players.edit");
  const tGame = useTranslations("game");
  const router = useRouter();
  const [pendingGame, setPendingGame] = useState<GameSlug | null>(null);
  const [confirming, setConfirming] = useState<GameSlug | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleAdd(game: GameSlug) {
    setPendingGame(game);
    setConfirming(null);
    startTransition(async () => {
      const result = await addPlayerToGame(game, playerId);
      setPendingGame(null);
      if (!result.ok && result.error !== "alreadyThere") {
        toast.error(t(`gameAddError.${result.error}`));
        return;
      }
      toast.success(t("gameAddSuccess", { game: GAME_INFO[game].name }));
      router.push(withGame(`/admin/players/${playerId}`, game));
    });
  }

  return (
    <>
      <nav aria-label={tGame("switcherLabel")} className="grid w-fit auto-cols-fr grid-flow-col gap-1 rounded-xl bg-muted p-1">
        {GAMES.map((game) => {
          const active = game === currentGame;
          const color = active ? GAME_COLOR[game] : undefined;
          if (games.includes(game)) {
            return (
              <Link
                key={game}
                href={withGame(`/admin/players/${playerId}`, game)}
                title={tGame(game)}
                aria-current={active ? "page" : undefined}
                className={adminTabClassName(active, color)}
              >
                <GameMark game={game} />
                {GAME_INFO[game].shortName}
              </Link>
            );
          }
          const adding = pendingGame === game;
          return (
            <button
              key={game}
              type="button"
              disabled={!canAdd || isPending}
              title={canAdd ? t("gameAddButton", { game: GAME_INFO[game].shortName }) : t("gameNoProfile")}
              onClick={() => setConfirming(game)}
              className={cn(adminTabClassName(false), "border border-dashed border-border/70")}
            >
              {adding ? <Spinner /> : canAdd ? <PlusIcon /> : <GameMark game={game} />}
              {GAME_INFO[game].shortName}
            </button>
          );
        })}
      </nav>
      <AdminConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={t("gameAddConfirmTitle", { game: confirming ? GAME_INFO[confirming].name : "" })}
        description={t("gameAddConfirmDescription", { handle: playerHandle, game: confirming ? GAME_INFO[confirming].name : "" })}
        confirmLabel={t("gameAddConfirmSubmit")}
        cancelLabel={t("cancel")}
        onConfirm={() => confirming && handleAdd(confirming)}
      />
    </>
  );
}
