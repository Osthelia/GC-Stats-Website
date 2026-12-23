/**
 * GC-Stats - country-select
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo } from "react";
import { useLocale } from "next-intl";
import { countryList, countryName } from "@/lib/countries";
import { CountryFlag } from "@/components/admin/country-flag";
import { AdminSelectField, type AdminSelectOption } from "@/components/admin/admin-select-field";
import type { AppLocale } from "@/i18n/routing";

// The Combobox has no clear action and an option cannot be an empty string: "no country" is an entry of the list.
const NONE = "__none";

export function CountrySelect({
  id,
  value,
  onChange,
  placeholder,
  clearLabel,
  invalid,
  disabled,
  className,
}: {
  id?: string;
  value: string;
  onChange: (code: string) => void;
  placeholder: string;
  clearLabel: string;
  invalid?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const locale = useLocale() as AppLocale;
  const options = useMemo<AdminSelectOption[]>(
    () => [
      { value: NONE, label: clearLabel },
      ...countryList(locale).map((country) => ({
        value: country.code,
        label: countryName(country.code, locale) ?? country.code,
        description: country.code,
        icon: <CountryFlag code={country.code} className="size-3.5" />,
      })),
    ],
    [locale, clearLabel],
  );

  return (
    <AdminSelectField
      id={id}
      invalid={invalid}
      disabled={disabled}
      className={className}
      value={value || NONE}
      options={options}
      onValueChange={(next) => onChange(next === NONE ? "" : next)}
      labels={{ placeholder, search: placeholder }}
    />
  );
}
