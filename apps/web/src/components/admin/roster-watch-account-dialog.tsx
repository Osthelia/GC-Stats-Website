/**
 * GC-Stats - roster-watch-account-dialog
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { TeamPicker } from "@/components/admin/team-picker";
import { addMonitoredAccount } from "@/actions/admin-roster-watch";

/** Follows the X account of one team. */
export function RosterWatchAccountDialog() {
  const t = useTranslations("admin.rosterWatch.accounts");
  const tImport = useTranslations("admin.rosterWatch.import");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [team, setTeam] = useState<{ id: number; name: string } | null>(null);
  const [handle, setHandle] = useState("");
  const [errors, setErrors] = useState<{ team?: string; handle?: string }>({});

  function handleOpenChange(next: boolean) {
    if (next) {
      setTeam(null);
      setHandle("");
      setErrors({});
    }
    setOpen(next);
  }

  function handleSubmit() {
    startTransition(async () => {
      const result = await addMonitoredAccount({ teamId: team?.id ?? null, handle });
      if (!result.ok) {
        if (result.field) setErrors({ [result.field]: t(`error.${result.error}`) });
        else toast.error(t(`error.${result.error}`));
        return;
      }
      setOpen(false);
      toast.success(t("added"));
      router.refresh();
    });
  }

  return (
    <>
      <Button onClick={() => handleOpenChange(true)}>
        <Plus />
        {t("add")}
      </Button>
      <AdminFormDialog
        open={open}
        onOpenChange={handleOpenChange}
        title={t("add")}
        submitLabel={t("add")}
        cancelLabel={tImport("cancel")}
        onSubmit={handleSubmit}
        pending={isPending}
      >
        <AdminField label={t("team")} htmlFor="roster-watch-team" required error={errors.team}>
          <TeamPicker
            id="roster-watch-team"
            value={team}
            onChange={setTeam}
            placeholder={t("teamPlaceholder")}
            searchPlaceholder={t("teamSearch")}
            noResultsLabel={t("teamNoResults")}
          />
        </AdminField>
        <AdminField label={t("handle")} htmlFor="roster-watch-handle" required error={errors.handle}>
          <Input
            id="roster-watch-handle"
            value={handle}
            maxLength={80}
            placeholder="@handle"
            aria-invalid={!!errors.handle}
            onChange={(e) => setHandle(e.target.value)}
          />
        </AdminField>
      </AdminFormDialog>
    </>
  );
}
