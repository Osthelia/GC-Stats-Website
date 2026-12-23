/**
 * GC-Stats - tournament-picker
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useGame } from "@/lib/use-game";
import { searchSourceTournaments } from "@/actions/admin-tournament-entrants";
import type { TournamentPickerResult } from "@/lib/tournament-search";
import { AdminRemoteSelect } from "@/components/admin/admin-remote-select";

/** Searchable tournament select, built on the shared remote select. */
export function TournamentPicker({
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
  value: TournamentPickerResult | null;
  onChange: (tournament: TournamentPickerResult | null) => void;
  placeholder: string;
  searchPlaceholder: string;
  noResultsLabel: string;
  search?: (query: string) => Promise<TournamentPickerResult[]>;
  invalid?: boolean;
}) {
  const game = useGame();

  return (
    <AdminRemoteSelect
      id={id}
      invalid={invalid}
      value={value ? { value: String(value.id), label: value.name, description: `#${value.id}` } : null}
      onChange={(option) => onChange(option ? { id: Number(option.value), name: option.label } : null)}
      search={async (query) =>
        (await (search ?? ((q: string) => searchSourceTournaments(game, q)))(query)).map((r) => ({
          value: String(r.id),
          label: r.name,
          description: `#${r.id}`,
          keywords: [String(r.id)],
        }))
      }
      placeholder={placeholder}
      searchPlaceholder={searchPlaceholder}
      emptyLabel={noResultsLabel}
    />
  );
}
