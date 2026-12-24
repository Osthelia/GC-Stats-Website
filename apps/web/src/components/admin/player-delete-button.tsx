/**
 * GC-Stats - player-delete-button
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Trash2Icon } from "lucide-react";
import { GAME_INFO, type GameSlug } from "@gc-stats/db/game";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { GameMark } from "@/components/game-switch-tabs";
import { deletePlayer } from "@/actions/admin-players";
import { useGame } from "@/lib/use-game";

/**
 * Deletes the profile of a player. With a single profile it is a plain confirmation, with profiles in several
 * games (`games`, the ones the viewer may delete) it asks which of them to delete: one game or all.
 */
export function PlayerDeleteButton({ playerId, playerHandle, games }: { playerId: number; playerHandle: string; games: readonly GameSlug[] }) {
  const game = useGame();
  const t = useTranslations("admin.players.edit");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [selected, setSelected] = useState<GameSlug[]>([game]);

  const choosing = games.length > 1;
  const targets = choosing ? games.filter((g) => selected.includes(g)) : [game];

  function open() {
    setSelected([game]);
    setConfirmOpen(true);
  }

  function toggle(target: GameSlug, checked: boolean) {
    setSelected((prev) => (checked ? [...prev, target] : prev.filter((g) => g !== target)));
  }

  function handleDelete() {
    startTransition(async () => {
      const deleted: GameSlug[] = [];
      for (const target of targets) {
        const result = await deletePlayer(target, playerId);
        if (!result.ok) {
          toast.error(
            choosing ? t("deleteGameError", { game: GAME_INFO[target].name, reason: t(`deleteError.${result.error}`) }) : t(`deleteError.${result.error}`),
          );
          break;
        }
        deleted.push(target);
      }
      setConfirmOpen(false);
      if (deleted.length === 0) return;
      toast.success(t("deleteSuccess"));
      if (deleted.includes(game)) {
        router.push("/admin/players");
      } else if (deleted.length > 0) {
        router.refresh();
      }
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" disabled={isPending} onClick={open} className="text-destructive hover:text-destructive">
        <Trash2Icon />
        {t("delete")}
      </Button>
      <AdminConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("confirmTitle")}
        description={choosing ? t("deleteChooseDescription", { handle: playerHandle }) : t("deleteConfirm", { handle: playerHandle })}
        confirmLabel={t("delete")}
        cancelLabel={t("cancel")}
        onConfirm={handleDelete}
        pending={isPending}
        confirmDisabled={targets.length === 0}
        destructive
      >
        {choosing && (
          <div role="group" aria-label={t("deleteChooseLabel")} className="flex flex-col gap-2">
            {games.map((target) => (
              <label
                key={target}
                className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border/60 bg-muted/30 px-3 py-2 text-sm font-medium"
              >
                <Checkbox checked={selected.includes(target)} disabled={isPending} onCheckedChange={(checked) => toggle(target, checked === true)} />
                <GameMark game={target} />
                {t("deleteChooseGame", { game: GAME_INFO[target].name })}
              </label>
            ))}
          </div>
        )}
      </AdminConfirmDialog>
    </>
  );
}
