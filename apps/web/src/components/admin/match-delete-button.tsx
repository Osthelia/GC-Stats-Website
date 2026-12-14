/**
 * GC-Stats - match-delete-button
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
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { deleteMatch } from "@/actions/admin-matches";
import { useGame } from "@/lib/use-game";

export function MatchDeleteButton({ matchId, tournamentId }: { matchId: number; tournamentId: number }) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.matches");
  const tMaps = useTranslations("admin.tournaments.matches.maps");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);

  function handleDelete() {
    startTransition(async () => {
      const result = await deleteMatch(game, matchId);
      if (!result.ok) {
        setConfirmOpen(false);
        toast.error(t(`deleteError.${result.error}`));
        return;
      }
      toast.success(t("deleteSuccess"));
      router.push(`/admin/tournaments/${tournamentId}/bracket-editor`);
    });
  }

  return (
    <>
      <Button variant="outline" disabled={isPending} onClick={() => setConfirmOpen(true)} className="text-destructive hover:text-destructive">
        <Trash2Icon />
        {t("deleteButton")}
      </Button>
      <AdminConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("deleteButton")}
        description={t("deleteConfirm")}
        confirmLabel={t("deleteButton")}
        cancelLabel={tMaps("cancel")}
        onConfirm={handleDelete}
        pending={isPending}
        destructive
      />
    </>
  );
}
