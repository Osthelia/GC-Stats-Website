/**
 * GC-Stats - stage-status-select
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { STAGE_STATUSES, type StageStatus } from "@/lib/stage-status";

/** Status picker for both stages and containers. */
export function StageStatusSelect({
  id,
  value,
  onChange,
  invalid,
}: {
  id: string;
  value: StageStatus;
  onChange: (value: StageStatus) => void;
  invalid?: boolean;
}) {
  const t = useTranslations("admin.tournaments.stages");

  return (
    <AdminSelectField
      id={id}
      searchable={false}
      value={value}
      options={STAGE_STATUSES.map((s) => ({ value: s, label: t(`stageStatus.${s}`) }))}
      onValueChange={(v) => v && onChange(v as StageStatus)}
      invalid={invalid}
    />
  );
}
