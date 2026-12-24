/**
 * GC-Stats - sessions-section
 *
 * The sessions of the account, with sign-out for each and for all.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import type { AccountSession } from "@osthelia/auth/client";
import { useLocale, useTranslations } from "next-intl";
import { SettingsCard } from "@/components/settings/settings-card";
import { ConfirmButton } from "./confirm-button";
import { useErrorText } from "./osthelia-auth";
import { dangerButtonClass } from "./styles";

export function SessionsSection({
  sessions,
  pending,
  error,
  revoke,
  revokeAll,
}: {
  sessions: AccountSession[];
  pending: boolean;
  error: Parameters<ReturnType<typeof useErrorText>>[0];
  revoke: (id: string) => void;
  revokeAll: () => void;
}) {
  const t = useTranslations("accountSettings.sessions");
  const locale = useLocale();
  const errorText = useErrorText();
  const dateFormat = new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric" });
  const message = errorText(error);

  return (
    <SettingsCard heading={t("heading")} description={t("description")}>
      <div className="flex flex-col gap-2.5">
        {[...sessions]
          .sort((a, b) => Number(b.current) - Number(a.current))
          .map((session) => (
            <div key={session.id} className="flex items-center gap-3 rounded-[10px] border border-neutral-800 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14px] font-medium text-neutral-100">{session.current ? t("current") : (session.user_agent ?? "-")}</div>
                <div className="truncate text-[12.5px] text-neutral-500">
                  {[session.ip_address, t("lastActive", { date: dateFormat.format(new Date(session.updated_at)) })].filter(Boolean).join(" · ")}
                </div>
              </div>
              {!session.current && <ConfirmButton label={t("revoke")} disabled={pending} onConfirm={() => revoke(session.id)} />}
            </div>
          ))}

        {message && (
          <p role="alert" className="text-[13px] text-[#e08585]">
            {message}
          </p>
        )}

        <div>
          <button type="button" onClick={revokeAll} disabled={pending} className={dangerButtonClass}>
            {t("revokeAll")}
          </button>
        </div>
      </div>
    </SettingsCard>
  );
}
