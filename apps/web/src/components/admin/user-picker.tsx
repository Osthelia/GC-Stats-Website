/**
 * GC-Stats - user-picker
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { searchUsersForLink, type UserPickerResult } from "@/actions/admin-players";
import { AdminRemoteSelect } from "@/components/admin/admin-remote-select";

/** Searchable site account select, built on the shared remote select. */
export function UserPicker({
  id,
  value,
  onChange,
  placeholder,
  searchPlaceholder,
  noResultsLabel,
  search = searchUsersForLink,
  invalid,
}: {
  id?: string;
  value: { id: string; username: string | null } | null;
  onChange: (user: { id: string; username: string | null } | null) => void;
  placeholder: string;
  searchPlaceholder: string;
  noResultsLabel: string;
  /** Defaults to the admin-gated searchUsersForLink action, callers with their own permission scope (e.g. /dashboard) pass their own search instead. */
  search?: (query: string) => Promise<UserPickerResult[]>;
  invalid?: boolean;
}) {
  return (
    <AdminRemoteSelect
      id={id}
      invalid={invalid}
      value={value ? { value: value.id, label: value.username ?? value.id } : null}
      onChange={(option) => onChange(option ? { id: option.value, username: option.label } : null)}
      search={async (query) => {
        const rows = await search(query);
        return rows.map((r) => ({ value: r.id, label: r.username ?? r.id, description: r.email ?? undefined, keywords: r.email ? [r.email] : undefined }));
      }}
      placeholder={placeholder}
      searchPlaceholder={searchPlaceholder}
      emptyLabel={noResultsLabel}
    />
  );
}
