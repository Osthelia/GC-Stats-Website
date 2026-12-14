/**
 * GC-Stats - assign-entrants-dialog
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { EntrantChecklist } from "@/components/admin/entrant-checklist";
import { assignEntrantsToContainer } from "@/actions/admin-containers";
import type { AdminEntrantRow } from "@/lib/admin-tournament-detail";
import { useGame } from "@/lib/use-game";

export function AssignEntrantsDialog({
  containerId,
  entrants,
  alreadyAssignedIds,
  assignedElsewhere,
  open,
  onOpenChange,
}: {
  containerId: number;
  entrants: AdminEntrantRow[];
  alreadyAssignedIds: number[];
  /** Entrant id -> name of the other group of the same stage it is already in. */
  assignedElsewhere: Record<number, string>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.stages");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selected, setSelected] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (open) setSelected(new Set(alreadyAssignedIds));
  }, [open, alreadyAssignedIds]);

  function toggle(id: number, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function handleSubmit() {
    const newIds = [...selected].filter((id) => !alreadyAssignedIds.includes(id));
    startTransition(async () => {
      const result = await assignEntrantsToContainer(game, containerId, newIds);
      if (!result.ok) {
        toast.error(t("error.notFound"));
        return;
      }
      onOpenChange(false);
      router.refresh();
      toast.success(t("assignEntrantsSuccess"));
    });
  }

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("assignEntrantsTitle")}
      description={t("assignEntrantsDescription")}
      submitLabel={isPending ? t("saving") : t("save")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
    >
      <EntrantChecklist
        entrants={entrants}
        selected={selected}
        onToggle={toggle}
        savedIds={alreadyAssignedIds}
        assignedElsewhere={assignedElsewhere}
        emptyLabel={t("assignEntrantsEmpty")}
        lockSaved
        showSeed
      />
    </AdminFormDialog>
  );
}
