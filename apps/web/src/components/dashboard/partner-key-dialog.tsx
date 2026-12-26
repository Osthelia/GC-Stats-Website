/**
 * GC-Stats - partner-key-dialog
 *
 * Creation and edition of a partner key by its owner: name and own rate limit.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { createPartnerApiKey, updatePartnerApiKey } from "@/actions/partner-api-keys";
import type { ApiKeyFieldErrors, ApiKeyInput } from "@/lib/partner-api/validation";
import type { DashboardApiKeyRow } from "@/lib/dashboard-api-keys";

/** Mounted only while open, so the form starts from the key every time. `apiKey` null creates one. */
export function PartnerKeyDialog({
  apiKey,
  organizationId,
  onClose,
  onCreated,
}: {
  apiKey: DashboardApiKeyRow | null;
  organizationId: number | null;
  onClose: () => void;
  onCreated: (plainKey: string) => void;
}) {
  const t = useTranslations("dashboard.apiKeys");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<ApiKeyFieldErrors>({});
  const [form, setForm] = useState<ApiKeyInput>({ clientName: apiKey?.clientName ?? "", rateLimit: apiKey?.rateLimit?.toString() ?? "" });

  function handleSubmit() {
    setFieldErrors({});
    startTransition(async () => {
      let plainKey: string | null = null;
      if (apiKey) {
        const result = await updatePartnerApiKey(organizationId, apiKey.id, form);
        if (!result.ok) return showErrors(result);
      } else {
        const result = await createPartnerApiKey(organizationId, form);
        if (!result.ok) return showErrors(result);
        plainKey = result.plainKey;
      }
      onClose();
      router.refresh();
      toast.success(apiKey ? t("updateSuccess") : t("createSuccess"));
      if (plainKey) onCreated(plainKey);
    });
  }

  function showErrors({ error, fieldErrors }: { error?: "notFound" | "noPartnerAccount"; fieldErrors: ApiKeyFieldErrors }) {
    if (error) toast.error(t(`error.${error}`));
    setFieldErrors(fieldErrors);
  }

  const err = (field: keyof ApiKeyFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);

  return (
    <AdminFormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={apiKey ? t("editTitle") : t("createTitle")}
      description={apiKey ? t("editDescription") : t("createDescription")}
      submitLabel={t("save")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
    >
      <AdminField label={t("fieldClientName")} htmlFor="pk-client-name" required error={err("clientName")}>
        <Input
          id="pk-client-name"
          value={form.clientName}
          onChange={(e) => setForm((prev) => ({ ...prev, clientName: e.target.value }))}
          aria-invalid={!!fieldErrors.clientName}
        />
      </AdminField>
      <AdminField label={t("fieldRateLimit")} htmlFor="pk-rate-limit" error={err("rateLimit")} hint={t("fieldRateLimitHint")}>
        <Input
          id="pk-rate-limit"
          type="number"
          min="1"
          value={form.rateLimit}
          onChange={(e) => setForm((prev) => ({ ...prev, rateLimit: e.target.value }))}
          aria-invalid={!!fieldErrors.rateLimit}
        />
      </AdminField>
    </AdminFormDialog>
  );
}
