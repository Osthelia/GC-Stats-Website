/**
 * GC-Stats - set-dialog
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useState, useTransition } from "react";
import { useGame } from "@/lib/use-game";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { createContainerSet, updateContainerSet, type ContainerFieldErrors } from "@/actions/admin-containers";
import type { AdminContainerRow } from "@/lib/admin-tournament-detail";
import type { SetOption } from "@/components/admin/container-dialog";

const ROOT_VALUE = "root";
const NO_CLIENT_VALUE = "none";

/** Creates a set, or edits the one given. A new set can be nested in another set. */
export function SetDialog({
  stageId,
  set: existing,
  sets = [],
  defaultParentId = null,
  open,
  onOpenChange,
}: {
  stageId: number;
  set?: AdminContainerRow | null;
  sets?: SetOption[];
  defaultParentId?: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.stages");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<ContainerFieldErrors>({});
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState(ROOT_VALUE);
  const [riotClient, setRiotClient] = useState(NO_CLIENT_VALUE);

  useEffect(() => {
    if (!open) return;
    setName(existing?.name ?? "");
    setRiotClient(existing?.riotClient ?? NO_CLIENT_VALUE);
    setParentId(defaultParentId === null ? ROOT_VALUE : String(defaultParentId));
    setFieldErrors({});
  }, [open, existing, defaultParentId]);

  function handleSubmit() {
    setFieldErrors({});
    startTransition(async () => {
      const result = existing
        ? await updateContainerSet(game, existing.id, stageId, { name, riotClient: riotClient === NO_CLIENT_VALUE ? null : riotClient })
        : await createContainerSet(game, stageId, { name, parentId: parentId === ROOT_VALUE ? null : Number(parentId) });
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      onOpenChange(false);
      router.refresh();
      toast.success(existing ? t("setUpdateSuccess") : t("setAddSuccess"));
    });
  }

  const err = (field: keyof ContainerFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);

  const riotClientOptions = [
    { value: NO_CLIENT_VALUE, label: t("riotClientUnset") },
    { value: "esports", label: t("riotClientEsports") },
    { value: "region", label: t("riotClientRegion") },
  ];

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={existing ? t("setEditTitle") : t("setAddTitle")}
      description={existing ? t("setEditDescription") : t("setAddDescription")}
      submitLabel={isPending ? t("saving") : t("save")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
    >
      <AdminField label={t("fieldContainerName")} htmlFor="set-name" required error={err("name")}>
        <Input id="set-name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!fieldErrors.name} />
      </AdminField>

      {existing && game === "valorant" && (
        <AdminField label={t("fieldRiotClient")} htmlFor="set-riot-client" error={err("riotClient")} hint={t("fieldRiotClientHint")}>
          <AdminSelectField
            id="set-riot-client"
            searchable={false}
            value={riotClient}
            options={riotClientOptions}
            onValueChange={(v) => v && setRiotClient(v)}
            invalid={!!fieldErrors.riotClient}
          />
        </AdminField>
      )}

      {!existing && sets.length > 0 && (
        <AdminField label={t("fieldParentSet")} htmlFor="set-parent" error={err("parentId")} hint={t("fieldParentSetHint")}>
          <AdminSelectField
            id="set-parent"
            value={parentId}
            options={[{ value: ROOT_VALUE, label: t("parentSetNone") }, ...sets.map((s) => ({ value: String(s.id), label: s.label }))]}
            onValueChange={(v) => v && setParentId(v)}
            invalid={!!fieldErrors.parentId}
          />
        </AdminField>
      )}
    </AdminFormDialog>
  );
}
