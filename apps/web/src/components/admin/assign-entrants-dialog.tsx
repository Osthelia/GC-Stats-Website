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
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { assignEntrantsToContainer } from "@/actions/admin-containers";
import type { AdminEntrantRow } from "@/lib/admin-tournament-detail";
import { cn } from "@/lib/utils";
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

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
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
      <div className="flex max-h-80 flex-col gap-1 overflow-y-auto">
        {entrants.length === 0 && <p className="text-sm text-muted-foreground">{t("assignEntrantsEmpty")}</p>}
        {entrants.map((entrant) => {
          const otherGroup = assignedElsewhere[entrant.id];
          const locked = alreadyAssignedIds.includes(entrant.id) || otherGroup !== undefined;
          return (
            <label
              key={entrant.id}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-accent",
                !locked && "cursor-pointer active:bg-accent/70",
                otherGroup !== undefined && "opacity-50",
              )}
            >
              <Checkbox checked={selected.has(entrant.id)} disabled={locked} onCheckedChange={() => toggle(entrant.id)} />
              <span className="flex-1 truncate">{entrant.displayName}</span>
              {otherGroup !== undefined && <span className="text-xs text-muted-foreground">{t("assignEntrantsInGroup", { name: otherGroup })}</span>}
              <span className="text-xs text-muted-foreground">{entrant.seed !== null ? `#${entrant.seed}` : ""}</span>
            </label>
          );
        })}
      </div>
    </AdminFormDialog>
  );
}
