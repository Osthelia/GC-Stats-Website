/**
 * GC-Stats - qualification-color-field
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { AdminField } from "@/components/admin/admin-field";
import { QUALIFICATION_COLORS, QUALIFICATION_COLOR_HEX, type QualificationColor } from "@/lib/qualification-color";

export function QualificationColorField({
  idPrefix,
  value,
  error,
  onChange,
}: {
  idPrefix: string;
  value: QualificationColor;
  error?: string;
  onChange: (color: QualificationColor) => void;
}) {
  const t = useTranslations("admin.tournaments.qualifications");
  return (
    <AdminField label={t("fieldColor")} htmlFor={`${idPrefix}-color-${QUALIFICATION_COLORS[0]}`} required error={error}>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label={t("fieldColor")}>
        {QUALIFICATION_COLORS.map((color) => (
          <Button
            key={color}
            id={`${idPrefix}-color-${color}`}
            type="button"
            variant={value === color ? "default" : "outline"}
            aria-pressed={value === color}
            onClick={() => onChange(color)}
          >
            <span className="size-3 shrink-0 rounded-full border border-black/30" style={{ background: QUALIFICATION_COLOR_HEX[color] }} />
            {t(`color.${color}`)}
          </Button>
        ))}
      </div>
    </AdminField>
  );
}
