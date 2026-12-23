/**
 * GC-Stats - admin-list-toolbar
 *
 * Search form and filters of an admin list, kept in the URL.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { SearchIcon } from "lucide-react";
import { useRouter, usePathname } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { AdminSelectField } from "@/components/admin/admin-select-field";

export type AdminListFilterOption = { value: string; label: string };
export type AdminListFilterDef = { key: string; value: string; label: string; options: AdminListFilterOption[] };

// A select option cannot be an empty string: "no filter" travels as this value.
const ANY = "any";

export function AdminListToolbar({
  searchPlaceholder,
  searchValue,
  query,
  filters = [],
}: {
  searchPlaceholder: string;
  searchValue: string;
  /** Query kept when searching or filtering (sort, direction, ...). */
  query: Record<string, string>;
  filters?: AdminListFilterDef[];
}) {
  const t = useTranslations("admin.header");
  const router = useRouter();
  const pathname = usePathname();
  const [q, setQ] = useState(searchValue);

  function push(next: Record<string, string>) {
    const merged = { ...query, ...Object.fromEntries(filters.map((f) => [f.key, f.value])), q, ...next };
    router.push({ pathname, query: Object.fromEntries(Object.entries(merged).filter(([k, v]) => v !== "" && k !== "page")) });
  }

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        push({ q });
      }}
    >
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={searchPlaceholder} aria-label={searchPlaceholder} className="w-64" />
      <Button type="submit" variant="outline" size="icon" aria-label={t("selectSearch")}>
        <SearchIcon />
      </Button>
      {filters.map((filter) => (
        <AdminSelectField
          key={filter.key}
          aria-label={filter.label}
          className="w-44"
          value={filter.value || ANY}
          options={filter.options.map((o) => ({ value: o.value || ANY, label: o.label }))}
          onValueChange={(v) => push({ [filter.key]: v === ANY ? "" : v })}
        />
      ))}
    </form>
  );
}
