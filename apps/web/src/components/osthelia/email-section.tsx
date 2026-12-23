/**
 * GC-Stats - email-section
 *
 * The email address of the account: the confirmation state and the change.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useCredentials, useEmailVerification } from "@osthelia/auth/react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { SettingsCard } from "@/components/settings/settings-card";
import { useErrorText } from "./osthelia-auth";
import { usePasswordConfirm } from "./password-confirm";
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from "./styles";

export function EmailSection({ email, verified }: { email: string; verified: boolean }) {
  const t = useTranslations("accountSettings.email");
  const locale = useLocale();
  const errorText = useErrorText();
  const credentials = useCredentials();
  const verification = useEmailVerification();
  const confirm = usePasswordConfirm();
  const [newEmail, setNewEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const next = newEmail.trim();
    if (!next) return;
    confirm(async (confirmation) => {
      const result = await credentials.changeEmail({ newEmail: next, callbackURL: `/${locale}/settings/account`, ...confirmation });
      if (result.error) return result;
      setSentTo(next.toLowerCase());
      setNewEmail("");
    });
  }

  const error = errorText(credentials.error);
  const verifyError = errorText(verification.error);
  return (
    <SettingsCard heading={t("heading")} description={t("description")}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3.5" noValidate>
        <label className={labelClass}>
          {t("currentLabel")}
          <input type="email" value={email} disabled readOnly className={`${inputClass} opacity-60`} />
        </label>

        {email &&
          (verified ? (
            <p className="text-[13px] text-[#7cc48a]">{t("verification.verified")}</p>
          ) : (
            <div className="flex flex-col gap-2.5 rounded-[10px] border border-neutral-800 bg-[var(--gcs-surface-2)] p-3.5">
              <p className="text-[13px] text-neutral-300">{t("verification.unverified")}</p>
              <div>
                <button
                  type="button"
                  onClick={() => void verification.resend({ email, callbackURL: `/${locale}/settings/account` })}
                  disabled={verification.pending}
                  className={secondaryButtonClass}
                >
                  {verification.pending ? t("verification.sending") : t("verification.send")}
                </button>
              </div>
              {verifyError && (
                <p role="alert" className="text-[13px] text-[#e08585]">
                  {verifyError}
                </p>
              )}
              {verification.sent && <p className="text-[13px] text-[#7cc48a]">{t("verification.sent", { email })}</p>}
            </div>
          ))}

        <label className={labelClass}>
          <span className="flex items-center gap-1">
            {t("newLabel")}
            <span className="text-[#e08585]">*</span>
          </span>
          <input
            type="email"
            autoComplete="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            aria-invalid={Boolean(error)}
            className={inputClass}
          />
        </label>

        {error && (
          <p role="alert" className="text-[13px] text-[#e08585]">
            {error}
          </p>
        )}
        {sentTo && <p className="text-[13px] text-[#7cc48a]">{t("success", { email: sentTo })}</p>}

        <div>
          <button type="submit" disabled={credentials.pending} className={primaryButtonClass}>
            {t("submit")}
          </button>
        </div>
      </form>
    </SettingsCard>
  );
}
