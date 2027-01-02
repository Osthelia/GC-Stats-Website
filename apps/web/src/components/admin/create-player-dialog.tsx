/**
 * GC-Stats - create-player-dialog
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
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { CountrySelect } from "@/components/admin/country-select";
import { useDuplicateWarning } from "@/components/admin/duplicate-warning-dialog";
import { TeamPicker } from "@/components/admin/team-picker";
import { createPlayer, findPeopleWithHandle, type CreatePlayerFieldErrors } from "@/actions/admin-players";
import { useGame } from "@/lib/use-game";
import { gameHasVlr } from "@gc-stats/db/game";

export function CreatePlayerDialog() {
  const game = useGame();
  const t = useTranslations("admin.players");
  const tWarning = useTranslations("admin.duplicateWarning");
  const router = useRouter();
  const { confirmDuplicates, checking, dialog: duplicateDialog } = useDuplicateWarning();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<CreatePlayerFieldErrors>({});

  const [handle, setHandle] = useState("");
  const [countryCode, setCountryCode] = useState("");
  const [vlrId, setVlrId] = useState("");
  const [team, setTeam] = useState<{ id: number; name: string } | null>(null);

  function reset() {
    setHandle("");
    setCountryCode("");
    setVlrId("");
    setTeam(null);
    setFieldErrors({});
  }

  async function handleSubmit() {
    setFieldErrors({});
    const save = await confirmDuplicates({
      title: tWarning("handleTitle"),
      description: tWarning("handleDescription", { handle: handle.trim() }),
      findMatches: async () => (await findPeopleWithHandle(game, handle)).map((person) => ({ id: person.id, name: person.handle })),
    });
    if (!save) return;

    startTransition(async () => {
      const result = await createPlayer(game, { handle, countryCode, vlrId, teamId: team ? String(team.id) : "" });
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      setOpen(false);
      reset();
      router.refresh();
      toast.success(t("create.success", { handle }), {
        action: { label: t("create.manage"), onClick: () => router.push(`/admin/players/${result.id}`) },
      });
    });
  }

  const err = (field: keyof CreatePlayerFieldErrors) => (fieldErrors[field] ? t(`edit.error.${fieldErrors[field]}`) : undefined);

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon />
        {t("create.button")}
      </Button>
      <AdminFormDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) reset();
        }}
        title={t("create.title")}
        description={t("create.description")}
        submitLabel={t("create.submit")}
        cancelLabel={t("create.cancel")}
        onSubmit={handleSubmit}
        pending={isPending || checking}
      >
        <AdminField label={t("edit.fieldHandle")} htmlFor="create-player-handle" required error={err("handle")}>
          <Input id="create-player-handle" value={handle} onChange={(e) => setHandle(e.target.value)} aria-invalid={!!fieldErrors.handle} />
        </AdminField>

        <AdminField label={t("edit.fieldCountry")} htmlFor="create-player-country" error={err("countryCode")}>
          <CountrySelect
            id="create-player-country"
            value={countryCode}
            onChange={setCountryCode}
            placeholder={t("edit.fieldCountryPlaceholder")}
            clearLabel={t("edit.fieldCountryClear")}
            invalid={!!fieldErrors.countryCode}
          />
        </AdminField>

        {gameHasVlr(game) && (
          <AdminField label={t("edit.fieldVlrId")} htmlFor="create-player-vlr-id" error={err("vlrId")}>
            <Input id="create-player-vlr-id" inputMode="numeric" value={vlrId} onChange={(e) => setVlrId(e.target.value)} aria-invalid={!!fieldErrors.vlrId} />
          </AdminField>
        )}

        <AdminField label={t("edit.fieldTeam")} htmlFor="create-player-team" error={err("teamId")}>
          <TeamPicker
            id="create-player-team"
            value={team}
            onChange={setTeam}
            placeholder={t("edit.historyAddTeamPlaceholder")}
            searchPlaceholder={t("create.teamSearchPlaceholder")}
            noResultsLabel={t("create.teamNoResults")}
          />
        </AdminField>
      </AdminFormDialog>
      {duplicateDialog}
    </>
  );
}
