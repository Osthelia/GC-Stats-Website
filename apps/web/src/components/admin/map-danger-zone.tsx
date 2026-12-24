/**
 * GC-Stats - map-danger-zone
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { RotateCcwIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { deleteMap, resetMap } from "@/actions/admin-matches";
import { useGame } from "@/lib/use-game";

export function MapDangerZone({ mapId, tournamentId, matchId }: { mapId: number; tournamentId: number; matchId: number }) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.matches.maps");
  const router = useRouter();
  const [isResetPending, startReset] = useTransition();
  const [isDeletePending, startDelete] = useTransition();
  const [resetOpen, setResetOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  function handleReset() {
    startReset(async () => {
      const result = await resetMap(game, mapId);
      setResetOpen(false);
      if (!result.ok) {
        toast.error(t("resetMapError"));
        return;
      }
      router.refresh();
      toast.success(t("resetMapSuccess"));
      if (result.resultLocked) toast.warning(t("resultLocked"));
      if (result.resultKept) toast.warning(t("resultKept"));
    });
  }

  function handleDelete() {
    startDelete(async () => {
      const result = await deleteMap(game, mapId);
      if (!result.ok) {
        setDeleteOpen(false);
        toast.error(t("mapDeleteError"));
        return;
      }
      toast.success(t("mapDeleteSuccess"));
      if (result.resultLocked) toast.warning(t("resultLocked"));
      if (result.resultKept) toast.warning(t("resultKept"));
      router.push(`/admin/tournaments/${tournamentId}/matches/${matchId}`);
    });
  }

  return (
    <AdminSectionCard title={t("dangerZoneHeading")} className="border-destructive/30" contentClassName="flex flex-wrap gap-2">
      <Button variant="outline" disabled={isResetPending} onClick={() => setResetOpen(true)}>
        <RotateCcwIcon />
        {t("resetMapButton")}
      </Button>
      <Button variant="outline" disabled={isDeletePending} onClick={() => setDeleteOpen(true)} className="text-destructive hover:text-destructive">
        <Trash2Icon />
        {t("deleteButton")}
      </Button>

      <AdminConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title={t("resetMapButton")}
        description={t("resetMapConfirm")}
        confirmLabel={t("resetMapButton")}
        cancelLabel={t("cancel")}
        onConfirm={handleReset}
        pending={isResetPending}
        destructive
      />
      <AdminConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t("deleteButton")}
        description={t("deleteMapConfirm")}
        confirmLabel={t("deleteButton")}
        cancelLabel={t("cancel")}
        onConfirm={handleDelete}
        pending={isDeletePending}
        destructive
      />
    </AdminSectionCard>
  );
}
