/**
 * GC-Stats - confirm-button
 *
 * A small destructive button that asks to be clicked twice.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { useConfirmClick } from "@/lib/use-confirm-click";

export function ConfirmButton({ label, disabled, onConfirm }: { label: string; disabled?: boolean; onConfirm: () => void }) {
  const t = useTranslations("accountSettings");
  const { confirming, handleClick } = useConfirmClick(onConfirm);
  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled}
      className="rounded-[8px] px-3 py-1.5 text-[13px] font-medium text-[#e08585] transition-colors hover:bg-[#e08585]/10 disabled:opacity-60"
    >
      {confirming ? t("confirmClick") : label}
    </button>
  );
}
