/**
 * GC-Stats - organization-picker
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { searchOrganizationsForApiKey } from "@/actions/admin-api-keys";
import { AdminRemoteSelect } from "@/components/admin/admin-remote-select";

/** Searchable organization select, built on the shared remote select. */
export function OrganizationPicker({
  id,
  value,
  onChange,
  placeholder,
  searchPlaceholder,
  noResultsLabel,
  invalid,
}: {
  id?: string;
  value: { id: number; name: string } | null;
  onChange: (organization: { id: number; name: string } | null) => void;
  placeholder: string;
  searchPlaceholder: string;
  noResultsLabel: string;
  invalid?: boolean;
}) {
  return (
    <AdminRemoteSelect
      id={id}
      invalid={invalid}
      value={value ? { value: String(value.id), label: value.name } : null}
      onChange={(option) => onChange(option ? { id: Number(option.value), name: option.label } : null)}
      search={async (query) => (await searchOrganizationsForApiKey(query)).map((r) => ({ value: String(r.id), label: r.name, description: r.slug }))}
      placeholder={placeholder}
      searchPlaceholder={searchPlaceholder}
      emptyLabel={noResultsLabel}
    />
  );
}
