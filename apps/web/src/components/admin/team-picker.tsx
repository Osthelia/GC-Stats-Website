/**
 * GC-Stats - team-picker
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useGame } from "@/lib/use-game";
import { searchTeams } from "@/actions/admin-players";
import type { TeamPickerResult } from "@/lib/team-search";
import { CountryFlag } from "@/components/admin/country-flag";
import { AdminRemoteSelect } from "@/components/admin/admin-remote-select";

/** Searchable team select, built on the shared remote select. */
export function TeamPicker({
  id,
  value,
  onChange,
  placeholder,
  searchPlaceholder,
  noResultsLabel,
  search,
  invalid,
}: {
  id?: string;
  value: { id: number; name: string } | null;
  onChange: (team: { id: number; name: string } | null) => void;
  placeholder: string;
  searchPlaceholder: string;
  noResultsLabel: string;
  /** Defaults to the admin-gated searchTeams action, the team merge target picker passes its own source-excluding search instead. */
  search?: (query: string) => Promise<TeamPickerResult[]>;
  invalid?: boolean;
}) {
  const game = useGame();

  return (
    <AdminRemoteSelect
      id={id}
      invalid={invalid}
      value={value ? { value: String(value.id), label: value.name } : null}
      onChange={(option) => onChange(option ? { id: Number(option.value), name: option.label } : null)}
      search={async (query) =>
        (await (search ?? ((q: string) => searchTeams(game, q)))(query)).map((r) => ({
          value: String(r.id),
          label: r.name,
          description: `#${r.id}`,
          keywords: [String(r.id)],
          icon: <CountryFlag code={r.countryCode} className="size-3.5" />,
        }))
      }
      placeholder={placeholder}
      searchPlaceholder={searchPlaceholder}
      emptyLabel={noResultsLabel}
    />
  );
}
