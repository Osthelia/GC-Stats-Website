/**
 * GC-Stats - admin-select-field
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { Combobox, type ComboboxLabels, type ComboboxOption } from "@osthelia/dashboard-ui/components/combobox";

export type { ComboboxOption as AdminSelectOption };

type Props = Omit<React.ComponentProps<typeof Combobox>, "labels"> & {
  /** Overrides the default texts. */
  labels?: Partial<ComboboxLabels>;
};

/** The one select of the admin: search, icons and the other Combobox options all go through this component. */
export function AdminSelectField({ labels, ...props }: Props) {
  const t = useTranslations("admin.header");
  return (
    <Combobox
      {...props}
      labels={{
        placeholder: t("selectPlaceholder"),
        search: t("selectSearch"),
        empty: t("selectEmpty"),
        // The custom entry, remote search and link of the Combobox are not used by the admin yet.
        idle: "",
        loading: "",
        custom: "",
        customPlaceholder: "",
        backToList: "",
        openLink: "",
        ...labels,
      }}
    />
  );
}
