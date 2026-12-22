/**
 * GC-Stats - reset-password-form
 *
 * Sets a new password with the token from the reset link.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { usePasswordReset } from "@osthelia/auth/react";
import { useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import { PasswordInput } from "@/components/ui/password-input";
import { Link, useRouter } from "@/i18n/navigation";
import { OstheliaAuth, useErrorText } from "./osthelia-auth";
import { authCardClass, formButtonClass, inputClass, labelClass } from "./styles";

/** `token` comes from the link in the email. */
export function ResetPasswordForm({ token }: { token: string | null }) {
  return (
    <OstheliaAuth>
      <Form token={token} />
    </OstheliaAuth>
  );
}

function Form({ token }: { token: string | null }) {
  const t = useTranslations("auth.resetPassword");
  const router = useRouter();
  const errorText = useErrorText();
  const reset = usePasswordReset();
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [mismatch, setMismatch] = useState(false);

  useEffect(() => {
    if (!reset.done) return;
    const timer = setTimeout(() => router.push("/login"), 2000);
    return () => clearTimeout(timer);
  }, [reset.done, router]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    setMismatch(newPassword !== confirmation);
    if (newPassword !== confirmation) return;
    await reset.reset({ newPassword, token });
  }

  if (reset.done) {
    return (
      <div className={`${authCardClass} text-center`}>
        <p className="text-[14.5px] text-[#7cc48a]">{t("success")}</p>
      </div>
    );
  }

  const error = !token ? t("error.invalidOrExpired") : mismatch ? t("error.mismatch") : errorText(reset.error);
  return (
    <div className={authCardClass}>
      {!token ? (
        <p className="text-[13.5px] text-[#e08585]">{error}</p>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5" noValidate>
          <label className={labelClass}>
            <span>
              {t("newLabel")}
              <span className="text-red-500" aria-hidden>
                {" *"}
              </span>
            </span>
            <PasswordInput autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={inputClass} />
          </label>
          <label className={labelClass}>
            <span>
              {t("confirmLabel")}
              <span className="text-red-500" aria-hidden>
                {" *"}
              </span>
            </span>
            <PasswordInput autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} className={inputClass} />
          </label>

          {error && (
            <p role="alert" className="text-[13px] text-[#e08585]">
              {error}
            </p>
          )}

          <button type="submit" disabled={reset.pending} className={formButtonClass}>
            {reset.pending ? "…" : t("submit")}
          </button>
        </form>
      )}

      <p className="mt-6 text-center text-[13.5px] text-neutral-500">
        <Link href="/login" className="font-medium text-neutral-100 hover:text-[#e4ae22]">
          {t("backToLogin")}
        </Link>
      </p>
    </div>
  );
}
