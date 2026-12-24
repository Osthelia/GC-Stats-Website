/**
 * GC-Stats - discord-image-sanction-dialog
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
import { Label } from "@osthelia/dashboard-ui/components/label";
import { Textarea } from "@osthelia/dashboard-ui/components/textarea";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import { RequiredMark } from "@/components/admin/required-mark";
import { sanctionDiscordImage, type DiscordImageSanctionFieldErrors } from "@/actions/admin-discord-images";
import { DISCORD_IMAGE_SANCTION_REASON_MAX } from "@/lib/discord-bot/shared";
import type { AdminDiscordImageRow } from "@/lib/admin-discord-image-reviews";

type FormState = { blacklistGuild: boolean; blacklistUser: boolean; resetImage: boolean; editMessages: boolean; reason: string };

const EMPTY: FormState = { blacklistGuild: false, blacklistUser: false, resetImage: true, editMessages: true, reason: "" };

export function DiscordImageSanctionDialog({
  row,
  open,
  onOpenChange,
}: {
  row: AdminDiscordImageRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("admin.moderation.images.sanction");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [fieldErrors, setFieldErrors] = useState<DiscordImageSanctionFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setForm(EMPTY);
      setFieldErrors({});
      setFormError(null);
    }
  }, [open, row?.id]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  function handleSubmit() {
    if (!row) return;
    setFieldErrors({});
    setFormError(null);
    startTransition(async () => {
      const result = await sanctionDiscordImage(row.id, form);
      if (!result.ok) {
        if (result.error === "notFound") setFormError(t("error.notFound"));
        else setFieldErrors(result.fieldErrors ?? {});
        return;
      }
      onOpenChange(false);
      router.refresh();
      toast.success(result.queued > 0 ? t("successQueued", { count: result.queued }) : t("success"));
    });
  }

  const options: { key: "blacklistGuild" | "blacklistUser" | "resetImage" | "editMessages"; disabled: boolean }[] = [
    { key: "blacklistGuild", disabled: !!row?.guildBlacklisted },
    { key: "blacklistUser", disabled: !row?.editorDiscordId || !!row.userBlacklisted },
    { key: "resetImage", disabled: false },
    { key: "editMessages", disabled: false },
  ];
  const reasonError = fieldErrors.reason ? t(`error.reason.${fieldErrors.reason}`, { max: DISCORD_IMAGE_SANCTION_REASON_MAX }) : undefined;

  // The tooltip of an option explains why it is off when it cannot be picked, its effect otherwise.
  const optionHint = (key: (typeof options)[number]["key"], disabled: boolean) => {
    if (disabled && key === "blacklistUser" && !row?.editorDiscordId) return t("error.blacklistUser.noEditor");
    if (disabled) return t("alreadyBlacklisted");
    return t(`option.${key}.hint`);
  };

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("description")}
      submitLabel={isPending ? t("submitting") : t("submit")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
    >
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">
          {t("sanctionsLabel")}
          <RequiredMark />
        </p>
        {options.map(({ key, disabled }) => (
          <div key={key} className="flex items-center gap-3 rounded-lg border p-3">
            <Checkbox
              id={`dis-${key}`}
              checked={form[key]}
              disabled={disabled || isPending}
              onCheckedChange={(checked) => set(key, checked === true)}
              aria-invalid={!!fieldErrors.sanctions}
            />
            <Label htmlFor={`dis-${key}`} className="cursor-pointer">
              {t(`option.${key}.label`)}
            </Label>
            <AdminInfoHint>{optionHint(key, disabled)}</AdminInfoHint>
          </div>
        ))}
        {fieldErrors.sanctions && (
          <p role="alert" className="text-xs text-destructive">
            {t("error.sanctions.required")}
          </p>
        )}
        {fieldErrors.blacklistUser && (
          <p role="alert" className="text-xs text-destructive">
            {t("error.blacklistUser.noEditor")}
          </p>
        )}
      </div>

      <AdminField label={t("reasonLabel")} htmlFor="dis-reason" required error={reasonError} hint={t("reasonHint")}>
        <Textarea
          id="dis-reason"
          rows={3}
          value={form.reason}
          maxLength={DISCORD_IMAGE_SANCTION_REASON_MAX}
          onChange={(e) => set("reason", e.target.value)}
          aria-invalid={!!fieldErrors.reason}
          disabled={isPending}
        />
      </AdminField>

      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}
    </AdminFormDialog>
  );
}
