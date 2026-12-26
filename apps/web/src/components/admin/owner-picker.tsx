/**
 * GC-Stats - owner-picker
 *
 * User or organization owner of a partner key or account.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Segmented } from "@osthelia/dashboard-ui/components/segmented";
import { AdminField } from "@/components/admin/admin-field";
import { AdminRemoteSelect } from "@/components/admin/admin-remote-select";
import { searchUsersForLink } from "@/actions/admin-players";
import { searchOrganizationsForApiKey } from "@/actions/admin-api-keys";
import type { ApiKeyOwner } from "@/lib/partner-api/accounts";

export function OwnerPicker({ onChange, invalid }: { onChange: (owner: ApiKeyOwner | null) => void; invalid: boolean }) {
  const t = useTranslations("admin.apiKeys");
  const [type, setType] = useState<ApiKeyOwner["type"]>("user");
  const [selected, setSelected] = useState<{ value: string; label: string } | null>(null);

  function select(option: { value: string; label: string } | null) {
    setSelected(option);
    if (!option) onChange(null);
    else onChange(type === "user" ? { type, userId: option.value } : { type, organizationId: Number(option.value) });
  }

  return (
    <AdminField label={t("fieldOwner")} htmlFor="ak-owner" required error={invalid ? t("error.ownerRequired") : undefined}>
      <div className="flex flex-col gap-2">
        <Segmented
          label={t("fieldOwner")}
          value={type}
          onValueChange={(next) => {
            setType(next);
            setSelected(null);
            onChange(null);
          }}
          options={[
            { value: "user", label: t("ownerUser") },
            { value: "organization", label: t("ownerOrganization") },
          ]}
        />
        <AdminRemoteSelect
          key={type}
          id="ak-owner"
          invalid={invalid}
          value={selected}
          onChange={select}
          search={async (query) =>
            type === "user"
              ? (await searchUsersForLink(query)).map((u) => ({ value: u.id, label: u.username ?? u.id, description: u.email ?? undefined }))
              : (await searchOrganizationsForApiKey(query)).map((o) => ({ value: String(o.id), label: o.name }))
          }
          placeholder={type === "user" ? t("ownerUserPlaceholder") : t("ownerOrganizationPlaceholder")}
          searchPlaceholder={type === "user" ? t("ownerUserSearchPlaceholder") : t("ownerOrganizationSearchPlaceholder")}
          emptyLabel={t("ownerNoResults")}
        />
      </div>
    </AdminField>
  );
}
