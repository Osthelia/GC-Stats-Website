/**
 * GC-Stats - password-section
 *
 * Sets or changes the password.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useCredentials } from "@osthelia/auth/react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { SettingsCard } from "@/components/settings/settings-card";
import { PasswordInput } from "@/components/ui/password-input";
import { useErrorText } from "./osthelia-auth";
import { inputClass, labelClass, primaryButtonClass } from "./styles";

/** Accounts created through Discord, Twitch or X have no password until they set one. */
export function PasswordSection({ hasPassword, onChanged }: { hasPassword: boolean; onChanged: () => void }) {
  const t = useTranslations("accountSettings.password");
  const errorText = useErrorText();
  const credentials = useCredentials();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setDone(false);
    setMismatch(next !== confirmation);
    if (next !== confirmation) return;
    const result = hasPassword
      ? await credentials.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true })
      : await credentials.setPassword({ newPassword: next });
    if (result.error) return;
    setCurrent("");
    setNext("");
    setConfirmation("");
    setDone(true);
    onChanged();
  }

  const error = mismatch ? t("error.mismatch") : errorText(credentials.error);
  return (
    <SettingsCard heading={t("heading")} description={hasPassword ? t("changeOnlyDescription") : t("setDescription")}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3.5" noValidate>
        {hasPassword && (
          <label className={labelClass}>
            {t("currentLabel")}
            <PasswordInput autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={inputClass} />
          </label>
        )}
        <label className={labelClass}>
          {t("newLabel")}
          <PasswordInput autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={inputClass} />
        </label>
        <label className={labelClass}>
          {t("confirmLabel")}
          <PasswordInput autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} className={inputClass} />
        </label>

        {error && (
          <p role="alert" className="text-[13px] text-[#e08585]">
            {error}
          </p>
        )}
        {done && <p className="text-[13px] text-[#7cc48a]">{t("success")}</p>}

        <div>
          <button type="submit" disabled={credentials.pending} className={primaryButtonClass}>
            {hasPassword ? t("submitChange") : t("submitSet")}
          </button>
        </div>
      </form>
    </SettingsCard>
  );
}
