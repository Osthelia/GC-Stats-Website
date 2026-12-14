/**
 * GC-Stats - create-person-dialog
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { CountrySelect } from "@/components/admin/country-select";
import { createPersonForOrganization, type CreatePersonFieldErrors } from "@/actions/dashboard-organizations";
import { useGame } from "@/lib/use-game";

/** Dashboard sibling of admin's CreatePlayerDialog, trimmed to handle+country (no team assignment, gated by the separate peopleCreate permission). */
export function CreatePersonDialog({ organizationId, onCreated }: { organizationId: number; onCreated: (person: { id: number; handle: string }) => void }) {
  const game = useGame();
  const t = useTranslations("dashboard.members");
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<CreatePersonFieldErrors>({});
  const [handle, setHandle] = useState("");
  const [countryCode, setCountryCode] = useState("");

  function reset() {
    setHandle("");
    setCountryCode("");
    setFieldErrors({});
  }

  function handleSubmit() {
    setFieldErrors({});
    startTransition(async () => {
      const result = await createPersonForOrganization(game, organizationId, handle, countryCode);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      setOpen(false);
      reset();
      toast.success(t("createPersonSuccess", { handle: result.handle }));
      onCreated({ id: result.id, handle: result.handle });
    });
  }

  const err = (field: keyof CreatePersonFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}` as "error.invalid") : undefined);

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        {t("createPersonButton")}
      </Button>
      <AdminFormDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) reset();
        }}
        title={t("createPersonTitle")}
        description={t("createPersonDescription")}
        submitLabel={t("createPersonSubmit")}
        cancelLabel={t("createPersonCancel")}
        onSubmit={handleSubmit}
        pending={isPending}
      >
        <AdminField label={t("createPersonHandleLabel")} htmlFor="create-person-handle" required error={err("handle")}>
          <Input id="create-person-handle" value={handle} onChange={(e) => setHandle(e.target.value)} aria-invalid={!!fieldErrors.handle} />
        </AdminField>

        <AdminField label={t("createPersonCountryLabel")} htmlFor="create-person-country" error={err("countryCode")}>
          <CountrySelect
            id="create-person-country"
            value={countryCode}
            onChange={setCountryCode}
            placeholder={t("createPersonCountryPlaceholder")}
            clearLabel={t("createPersonCountryClear")}
            invalid={!!fieldErrors.countryCode}
          />
        </AdminField>
      </AdminFormDialog>
    </>
  );
}
