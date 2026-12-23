/**
 * GC-Stats - admin-remote-select
 *
 * Select whose options come from a server search (users, teams, organizations).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useRef, useState } from "react";
import { AdminSelectField, type AdminSelectOption } from "@/components/admin/admin-select-field";

const SEARCH_DELAY_MS = 250;

export function AdminRemoteSelect({
  value,
  onChange,
  search,
  id,
  invalid,
  disabled,
  placeholder,
  searchPlaceholder,
  emptyLabel,
}: {
  value: AdminSelectOption | null;
  onChange: (option: AdminSelectOption | null) => void;
  search: (query: string) => Promise<AdminSelectOption[]>;
  id?: string;
  invalid?: boolean;
  disabled?: boolean;
  placeholder: string;
  searchPlaceholder: string;
  emptyLabel: string;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AdminSelectOption[]>([]);
  const [loading, setLoading] = useState(true);
  const searchRef = useRef(search);
  const requestId = useRef(0);

  useEffect(() => {
    searchRef.current = search;
  });

  useEffect(() => {
    const current = ++requestId.current;
    setLoading(true);
    const timeout = setTimeout(
      () => {
        searchRef
          .current(query)
          .then((rows) => {
            if (current === requestId.current) setResults(rows);
          })
          .catch(() => {
            if (current === requestId.current) setResults([]);
          })
          .finally(() => {
            if (current === requestId.current) setLoading(false);
          });
      },
      query ? SEARCH_DELAY_MS : 0,
    );
    return () => clearTimeout(timeout);
  }, [query]);

  // The current value stays selectable even when the last search does not return it.
  const options = value && !results.some((o) => o.value === value.value) ? [value, ...results] : results;

  return (
    <AdminSelectField
      id={id}
      invalid={invalid}
      disabled={disabled}
      value={value?.value ?? ""}
      options={options}
      loading={loading}
      onQueryChange={setQuery}
      onValueChange={(_, option) => onChange(option ?? null)}
      labels={{ placeholder, search: searchPlaceholder, empty: emptyLabel, loading: searchPlaceholder }}
    />
  );
}
