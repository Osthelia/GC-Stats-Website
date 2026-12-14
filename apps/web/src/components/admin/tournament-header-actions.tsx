/**
 * GC-Stats - tournament-header-actions
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PencilIcon, PowerIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { TournamentDialog } from "@/components/admin/tournament-dialog";
import { toggleTournamentActive, deleteTournament } from "@/actions/admin-tournaments";
import type { AdminTournamentDetailRow } from "@/lib/admin-tournaments";
import { useGame } from "@/lib/use-game";

/**
 * Buttons of the tournament header that change something: edit first, the navigation links (children) in the middle,
 * then activation and deletion. Without manage rights only the links remain.
 */
export function TournamentHeaderActions({
  tournament,
  pointTypeOptions,
  canManage,
  children,
}: {
  tournament: AdminTournamentDetailRow;
  pointTypeOptions: { id: number; name: string }[];
  canManage: boolean;
  children: React.ReactNode;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments");
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<"toggle" | "delete" | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleToggleActive() {
    startTransition(async () => {
      const result = await toggleTournamentActive(game, tournament.id);
      setConfirm(null);
      if (!result.ok) {
        toast.error(t(`error.${result.error}`));
        return;
      }
      router.refresh();
      toast.success(result.active ? t("activateSuccess") : t("deactivateSuccess"));
    });
  }

  function handleDelete() {
    startTransition(async () => {
      const result = await deleteTournament(game, tournament.id);
      if (!result.ok) {
        setConfirm(null);
        toast.error(t(`error.${result.error}`));
        return;
      }
      toast.success(t("deleteSuccess"));
      router.push("/admin/tournaments");
    });
  }

  return (
    <>
      {canManage && (
        <Button onClick={() => setEditing(true)}>
          <PencilIcon />
          {t("editButton")}
        </Button>
      )}
      {children}
      {canManage && (
        <>
          <Button variant="outline" disabled={isPending} onClick={() => setConfirm("toggle")}>
            <PowerIcon />
            {t(tournament.active ? "deactivateAction" : "activateAction")}
          </Button>
          <Button variant="outline" disabled={isPending} onClick={() => setConfirm("delete")} className="text-destructive hover:text-destructive">
            <Trash2Icon />
            {t("deleteButton")}
          </Button>

          <TournamentDialog tournament={tournament} pointTypeOptions={pointTypeOptions} open={editing} onOpenChange={setEditing} />

          <AdminConfirmDialog
            open={confirm === "toggle"}
            onOpenChange={(open) => !open && setConfirm(null)}
            title={t(tournament.active ? "deactivateAction" : "activateAction")}
            description={tournament.active ? t("deactivateConfirm") : t("activateConfirm")}
            confirmLabel={t(tournament.active ? "deactivateAction" : "activateAction")}
            cancelLabel={t("cancel")}
            onConfirm={handleToggleActive}
            pending={isPending}
          />
          <AdminConfirmDialog
            open={confirm === "delete"}
            onOpenChange={(open) => !open && setConfirm(null)}
            title={t("deleteTitle")}
            description={t("deleteConfirm", { name: tournament.name })}
            confirmLabel={t("deleteButton")}
            cancelLabel={t("cancel")}
            onConfirm={handleDelete}
            pending={isPending}
            destructive
          />
        </>
      )}
    </>
  );
}
