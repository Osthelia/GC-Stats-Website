/**
 * GC-Stats - create-team-dialog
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
import { createTeam, findTeamsWithShortName, type CreateTeamFieldErrors } from "@/actions/admin-teams";
import { useGame } from "@/lib/use-game";
import { gameHasVlr } from "@gc-stats/db/game";

export function CreateTeamDialog() {
  const game = useGame();
  const t = useTranslations("admin.teams");
  const tWarning = useTranslations("admin.duplicateWarning");
  const router = useRouter();
  const { confirmDuplicates, checking, dialog: duplicateDialog } = useDuplicateWarning();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<CreateTeamFieldErrors>({});

  const [name, setName] = useState("");
  const [shortName, setShortName] = useState("");
  const [countryCode, setCountryCode] = useState("");
  const [vlrId, setVlrId] = useState("");

  function reset() {
    setName("");
    setShortName("");
    setCountryCode("");
    setVlrId("");
    setFieldErrors({});
  }

  async function handleSubmit() {
    setFieldErrors({});
    const save = await confirmDuplicates({
      title: tWarning("shortNameTitle"),
      description: tWarning("shortNameDescription", { shortName: shortName.trim() }),
      findMatches: () => findTeamsWithShortName(game, shortName),
    });
    if (!save) return;

    startTransition(async () => {
      const result = await createTeam(game, { name, shortName, countryCode, vlrId });
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      setOpen(false);
      reset();
      router.refresh();
      toast.success(t("create.success", { name }), {
        action: { label: t("create.manage"), onClick: () => router.push(`/admin/teams/${result.id}`) },
      });
    });
  }

  const err = (field: keyof CreateTeamFieldErrors) => (fieldErrors[field] ? t(`edit.error.${fieldErrors[field]}`) : undefined);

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
        <AdminField label={t("edit.fieldName")} htmlFor="create-team-name" required error={err("name")}>
          <Input id="create-team-name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!fieldErrors.name} />
        </AdminField>

        <AdminField label={t("edit.fieldShortName")} htmlFor="create-team-short-name" error={err("shortName")}>
          <Input id="create-team-short-name" value={shortName} onChange={(e) => setShortName(e.target.value)} aria-invalid={!!fieldErrors.shortName} />
        </AdminField>

        <AdminField label={t("edit.fieldCountry")} htmlFor="create-team-country" error={err("countryCode")}>
          <CountrySelect
            id="create-team-country"
            value={countryCode}
            onChange={setCountryCode}
            placeholder={t("edit.fieldCountryPlaceholder")}
            clearLabel={t("edit.fieldCountryClear")}
            invalid={!!fieldErrors.countryCode}
          />
        </AdminField>

        {gameHasVlr(game) && (
          <AdminField label={t("edit.fieldVlrId")} htmlFor="create-team-vlr-id" error={err("vlrId")}>
            <Input id="create-team-vlr-id" inputMode="numeric" value={vlrId} onChange={(e) => setVlrId(e.target.value)} aria-invalid={!!fieldErrors.vlrId} />
          </AdminField>
        )}
      </AdminFormDialog>
      {duplicateDialog}
    </>
  );
}
