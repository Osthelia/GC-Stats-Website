/**
 * GC-Stats - create-organization-dialog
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
import { type GameSlug } from "@gc-stats/db/game";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { GameChips } from "@/components/admin/game-chips";
import { useGame } from "@/lib/use-game";
import { UserPicker } from "@/components/admin/user-picker";
import { createOrganization, type CreateOrganizationFieldErrors } from "@/actions/admin-organizations";

export function CreateOrganizationDialog() {
  const t = useTranslations("admin.organizations");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<CreateOrganizationFieldErrors>({});
  const currentGame = useGame();
  const [name, setName] = useState("");
  const [games, setGames] = useState<GameSlug[]>([currentGame]);
  // Empty means no owner: the organization waits to be claimed.
  const [owner, setOwner] = useState<{ id: string; username: string | null } | null>(null);

  function reset() {
    setName("");
    setGames([currentGame]);
    setOwner(null);
    setFieldErrors({});
  }

  function handleSubmit() {
    setFieldErrors({});
    startTransition(async () => {
      const result = await createOrganization({ name, games, ownerUserId: owner?.id ?? null });
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      setOpen(false);
      reset();
      router.refresh();
      toast.success(t("create.success", { name }), {
        action: { label: t("create.manage"), onClick: () => router.push(`/admin/organizations/${result.id}`) },
      });
    });
  }

  const err = (field: keyof CreateOrganizationFieldErrors) => (fieldErrors[field] ? t(`edit.error.${fieldErrors[field]}`) : undefined);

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
        pending={isPending}
      >
        <AdminField label={t("edit.fieldName")} htmlFor="create-organization-name" required error={err("name")}>
          <Input id="create-organization-name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!fieldErrors.name} />
        </AdminField>
        <AdminField label={t("edit.fieldGames")} htmlFor="create-organization-games" required error={err("games")}>
          <GameChips id="create-organization-games" value={games} onChange={setGames} invalid={!!fieldErrors.games} />
        </AdminField>
        <AdminField label={t("create.fieldOwner")} htmlFor="create-organization-owner" error={err("owner")}>
          <UserPicker
            value={owner}
            onChange={setOwner}
            placeholder={t("create.ownerDefault")}
            searchPlaceholder={t("create.ownerSearch")}
            noResultsLabel={t("create.ownerNoResults")}
          />
        </AdminField>
      </AdminFormDialog>
    </>
  );
}
