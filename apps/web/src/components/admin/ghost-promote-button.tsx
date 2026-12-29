/**
 * GC-Stats - ghost-promote-button
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { GhostIcon, GlobeIcon } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { markTeamAsGhost, promoteGhostPlayer, promoteGhostTeam } from "@/actions/admin-ghost-matches";
import { useGame } from "@/lib/use-game";

type GhostPromoteButtonProps = { id: number; name: string } & ({ kind: "team"; isGhost: boolean } | { kind: "player"; isGhost: true });

/** Turns a ghost team or player into a regular public profile, or marks a public team as not GC (ghost). */
export function GhostPromoteButton({ kind, id, name, isGhost }: GhostPromoteButtonProps) {
  const game = useGame();
  const t = useTranslations("admin.ghost");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const label = isGhost ? t("promote") : t("mark");

  function handleConfirm() {
    startTransition(async () => {
      const action = kind === "player" ? promoteGhostPlayer : isGhost ? promoteGhostTeam : markTeamAsGhost;
      const result = await action(game, id);
      setConfirmOpen(false);
      if (!result.ok) {
        toast.error(isGhost ? t(`promoteError.${result.error}`) : t("markError"));
        return;
      }
      toast.success(isGhost ? t("promoteSuccess") : t("markSuccess"));
      router.refresh();
    });
  }

  return (
    <>
      <Button variant="outline" disabled={isPending} onClick={() => setConfirmOpen(true)}>
        {isGhost ? <GlobeIcon /> : <GhostIcon />}
        {label}
      </Button>
      <AdminConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={isGhost ? t("promoteTitle") : t("markTitle")}
        description={isGhost ? t("promoteConfirm", { name }) : t("markConfirm", { name })}
        confirmLabel={label}
        cancelLabel={t("cancel")}
        onConfirm={handleConfirm}
        pending={isPending}
      />
    </>
  );
}
