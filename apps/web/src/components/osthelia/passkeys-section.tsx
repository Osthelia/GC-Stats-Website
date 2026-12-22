/**
 * GC-Stats - passkeys-section
 *
 * The passkeys of the account: add and remove.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import type { PasskeyData } from "@osthelia/auth/client";
import { useLocale, useTranslations } from "next-intl";
import { PasskeyIcon } from "@/components/icons/brand-icons";
import { SettingsCard } from "@/components/settings/settings-card";
import { ConfirmButton } from "./confirm-button";
import { useErrorText } from "./osthelia-auth";
import { secondaryButtonClass } from "./styles";

export function PasskeysSection({
  passkeys,
  canDelete,
  pending,
  error,
  add,
  remove,
}: {
  passkeys: PasskeyData[];
  canDelete: boolean;
  pending: boolean;
  error: Parameters<ReturnType<typeof useErrorText>>[0];
  add: () => void;
  remove: (id: string) => void;
}) {
  const t = useTranslations("accountSettings.passkeys");
  const locale = useLocale();
  const errorText = useErrorText();
  const dateFormat = new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric" });
  const message = errorText(error);

  return (
    <SettingsCard heading={t("heading")} description={t("description")}>
      <div className="flex flex-col gap-2.5">
        {passkeys.length === 0 && <p className="text-[13.5px] text-neutral-500">{t("empty")}</p>}

        {passkeys.map((passkey) => (
          <div key={passkey.id} className="flex items-center gap-3 rounded-[10px] border border-neutral-800 px-4 py-3">
            <span className="flex h-8 w-8 flex-none items-center justify-center rounded-[8px] bg-[#e4ae22]/12 text-[#e4ae22]">
              <PasskeyIcon className="h-[17px] w-[17px]" />
            </span>
            <div className="flex-1">
              <div className="text-[14.5px] font-medium text-neutral-100">{passkey.name || t("heading")}</div>
              {passkey.createdAt && (
                <div className="text-[12.5px] text-neutral-500">{t("createdAt", { date: dateFormat.format(new Date(passkey.createdAt)) })}</div>
              )}
            </div>
            {canDelete && <ConfirmButton label={t("delete")} disabled={pending} onConfirm={() => remove(passkey.id)} />}
          </div>
        ))}

        {message && (
          <p role="alert" className="text-[13px] text-[#e08585]">
            {message}
          </p>
        )}

        <button type="button" onClick={add} disabled={pending} className={`${secondaryButtonClass} mt-1 flex items-center justify-center gap-2 self-start`}>
          <PasskeyIcon className="h-[16px] w-[16px]" />
          {t("add")}
        </button>
      </div>
    </SettingsCard>
  );
}
