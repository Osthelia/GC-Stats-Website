/**
 * GC-Stats - organization-data-explorer-panel
 *
 * A site admin grants an organization the Data Explorer and the questions per
 * month it may spend on the platform key.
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
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminField } from "@/components/admin/admin-field";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { updateOrganizationDataExplorer, type UpdateOrgDataExplorerResult } from "@/actions/admin-organizations";
import { useRouter } from "@/i18n/navigation";

type Failure = Extract<UpdateOrgDataExplorerResult, { ok: false }>;

export function OrganizationDataExplorerPanel({
  organizationId,
  initialEnabled,
  initialQuota,
  canManage,
}: {
  organizationId: number;
  initialEnabled: boolean;
  initialQuota: number;
  canManage: boolean;
}) {
  const t = useTranslations("admin.organizations.dataExplorer");
  const router = useRouter();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [quota, setQuota] = useState(String(initialQuota));
  const [error, setError] = useState<Failure | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSave() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await updateOrganizationDataExplorer(organizationId, { enabled, monthlyQuota: quota.trim() === "" ? null : Number(quota) });
        if (!result.ok) {
          setError(result);
          return;
        }
        router.refresh();
        toast.success(t("saved"));
      } catch {
        toast.error(t("errors.failed"));
      }
    });
  }

  return (
    <AdminSectionCard
      title={t("title")}
      actions={
        canManage && (
          <Button onClick={handleSave} disabled={isPending}>
            {isPending && <Spinner />}
            {t("save")}
          </Button>
        )
      }
      contentClassName="flex flex-col gap-4"
    >
      <label className="flex items-center gap-2.5 text-sm font-medium">
        <Checkbox
          checked={enabled}
          disabled={!canManage}
          onCheckedChange={(checked) => {
            setEnabled(checked === true);
            setError(null);
          }}
        />
        {t("enabled")}
      </label>
      {enabled && (
        <AdminField
          label={t("quota")}
          htmlFor="organization-explorer-quota"
          required
          hint={t("quotaHint")}
          error={error ? t(`errors.${error.error}`, { available: error.available ?? 0 }) : null}
          className="max-w-xs"
        >
          <Input
            id="organization-explorer-quota"
            type="number"
            inputMode="numeric"
            value={quota}
            disabled={!canManage}
            aria-invalid={!!error}
            onChange={(e) => {
              setQuota(e.target.value);
              setError(null);
            }}
          />
        </AdminField>
      )}
    </AdminSectionCard>
  );
}
