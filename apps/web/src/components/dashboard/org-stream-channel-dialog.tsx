/**
 * GC-Stats - org-stream-channel-dialog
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
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Switch } from "@osthelia/dashboard-ui/components/switch";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { createStreamChannel, updateStreamChannel, type StreamChannelFieldErrors, type StreamChannelInput } from "@/actions/dashboard-streams";
import { STREAM_CHANNEL_TYPES, STREAM_PLATFORMS } from "@/lib/stream-platforms";
import type { OrganizationStreamChannelRow } from "@/lib/dashboard-streams-data";
import type { NewsLanguageOption } from "@/lib/news-languages";
import { useGame } from "@/lib/use-game";

function emptyState(languages: NewsLanguageOption[]): StreamChannelInput {
  return { name: "", platform: STREAM_PLATFORMS[0], type: STREAM_CHANNEL_TYPES[0], url: "", languageCode: languages[0]?.code ?? "", isActive: true };
}

function stateFromChannel(channel: OrganizationStreamChannelRow): StreamChannelInput {
  return {
    name: channel.name,
    platform: channel.platform,
    type: channel.type,
    url: channel.url,
    languageCode: channel.languageCode,
    isActive: channel.isActive,
  };
}

/** Adds a stream channel (no `channel`) or edits one, server side validated. */
export function OrgStreamChannelDialog({
  organizationId,
  channel,
  languages,
  open,
  onOpenChange,
}: {
  organizationId: number;
  channel: OrganizationStreamChannelRow | null;
  languages: NewsLanguageOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const game = useGame();
  const t = useTranslations("dashboard.streams");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState<StreamChannelInput>(emptyState(languages));
  const [errors, setErrors] = useState<StreamChannelFieldErrors>({});

  useEffect(() => {
    if (open) {
      setForm(channel ? stateFromChannel(channel) : emptyState(languages));
      setErrors({});
    }
    // The languages list is static for the page, only opening or switching channel resets the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, channel]);

  const set = <K extends keyof StreamChannelInput>(key: K, value: StreamChannelInput[K]) => setForm((prev) => ({ ...prev, [key]: value }));
  const err = (field: keyof StreamChannelFieldErrors) => (errors[field] ? t(`error.${errors[field]}` as "error.required") : undefined);
  const idPrefix = channel ? `stream-channel-edit-${channel.id}` : "stream-channel-add";

  function handleSubmit() {
    setErrors({});
    startTransition(async () => {
      const result = channel ? await updateStreamChannel(game, organizationId, channel.id, form) : await createStreamChannel(game, organizationId, form);
      if (!result.ok) {
        setErrors(result.fieldErrors);
        return;
      }
      onOpenChange(false);
      router.refresh();
      toast.success(channel ? t("saveSuccess") : t("addSuccess"));
    });
  }

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={channel ? t("editTitle", { name: channel.name }) : t("addTitle")}
      submitLabel={channel ? t("save") : t("addSubmit")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
    >
      <AdminField label={t("nameLabel")} htmlFor={`${idPrefix}-name`} required error={err("name")}>
        <Input
          id={`${idPrefix}-name`}
          value={form.name}
          onChange={(e) => set("name", e.target.value)}
          placeholder={t("namePlaceholder")}
          aria-invalid={!!errors.name}
        />
      </AdminField>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AdminField label={t("platformLabel")} htmlFor={`${idPrefix}-platform`} required error={err("platform")}>
          <AdminSelectField
            id={`${idPrefix}-platform`}
            invalid={!!errors.platform}
            value={form.platform}
            options={STREAM_PLATFORMS.map((p) => ({ value: p, label: t(`platform.${p}` as "platform.twitch") }))}
            onValueChange={(next) => set("platform", next)}
          />
        </AdminField>
        <AdminField label={t("typeLabel")} htmlFor={`${idPrefix}-type`} required error={err("type")}>
          <AdminSelectField
            id={`${idPrefix}-type`}
            invalid={!!errors.type}
            value={form.type}
            options={STREAM_CHANNEL_TYPES.map((v) => ({ value: v, label: t(`type.${v}` as "type.official") }))}
            onValueChange={(next) => set("type", next)}
          />
        </AdminField>
      </div>

      <AdminField label={t("urlLabel")} htmlFor={`${idPrefix}-url`} required error={err("url")}>
        <Input
          id={`${idPrefix}-url`}
          value={form.url}
          onChange={(e) => set("url", e.target.value)}
          placeholder={t("urlPlaceholder")}
          aria-invalid={!!errors.url}
        />
      </AdminField>

      <AdminField label={t("languageLabel")} htmlFor={`${idPrefix}-language`} required error={err("languageCode")}>
        <AdminSelectField
          id={`${idPrefix}-language`}
          invalid={!!errors.languageCode}
          value={form.languageCode}
          options={languages.map((l) => ({ value: l.code, label: l.name }))}
          onValueChange={(next) => set("languageCode", next)}
          labels={{ placeholder: t("languagePlaceholder") }}
        />
      </AdminField>

      <label className="flex items-center gap-2 text-sm font-medium">
        <Switch checked={form.isActive} onCheckedChange={(checked) => set("isActive", checked)} />
        {t("activeLabel")}
      </label>
    </AdminFormDialog>
  );
}
