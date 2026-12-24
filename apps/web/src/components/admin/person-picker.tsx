/**
 * GC-Stats - person-picker
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { GAME_INFO } from "@gc-stats/db/game";
import { useGame } from "@/lib/use-game";
import { searchPeople, type PersonPickerResult } from "@/actions/admin-players";
import { CountryFlag } from "@/components/admin/country-flag";
import { AdminRemoteSelect } from "@/components/admin/admin-remote-select";

type PickedPerson = { id: number; handle: string; countryCode: string | null; secondaryCountryCode: string | null };

/** Searchable person select, built on the shared remote select. */
export function PersonPicker({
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
  value: { id: number; handle: string; countryCode?: string | null; secondaryCountryCode?: string | null } | null;
  onChange: (person: PickedPerson | null) => void;
  placeholder: string;
  searchPlaceholder: string;
  noResultsLabel: string;
  /** Defaults to the admin-gated searchPeople action, /dashboard passes its own org-scoped search instead (a plain org member has no admin.access). */
  search?: (query: string) => Promise<PersonPickerResult[]>;
  invalid?: boolean;
}) {
  const game = useGame();
  const t = useTranslations("admin.personPicker");
  // The select only hands back its option: the last results keep the country codes to give back.
  const known = useRef(new Map<string, PersonPickerResult>());

  return (
    <AdminRemoteSelect
      id={id}
      invalid={invalid}
      value={
        value
          ? {
              value: String(value.id),
              label: value.handle,
              description: `#${value.id}`,
              icon: <CountryFlag code={value.countryCode ?? null} secondaryCode={value.secondaryCountryCode} className="h-3 w-4" />,
            }
          : null
      }
      onChange={(option) => {
        if (!option) return onChange(null);
        const result = known.current.get(option.value);
        onChange({
          id: Number(option.value),
          handle: option.label,
          countryCode: result?.countryCode ?? null,
          secondaryCountryCode: result?.secondaryCountryCode ?? null,
        });
      }}
      search={async (query) => {
        const rows = await (search ?? ((q: string) => searchPeople(game, q)))(query);
        for (const r of rows) known.current.set(String(r.id), r);
        return rows.map((r) => ({
          value: String(r.id),
          label: r.handle,
          description: [
            `#${r.id}`,
            r.inGame === false && t("notInGame", { game: GAME_INFO[game].shortName }),
            !!r.puuidClients?.length && t("puuidLinked", { clients: r.puuidClients.join(", ") }),
          ]
            .filter(Boolean)
            .join(" · "),
          keywords: [String(r.id)],
          icon: <CountryFlag code={r.countryCode} secondaryCode={r.secondaryCountryCode} className="h-3 w-4" />,
        }));
      }}
      placeholder={placeholder}
      searchPlaceholder={searchPlaceholder}
      emptyLabel={noResultsLabel}
    />
  );
}
