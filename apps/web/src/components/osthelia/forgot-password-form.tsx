/**
 * GC-Stats - forgot-password-form
 *
 * Asks Osthelia ID for a password reset link.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { usePasswordReset } from "@osthelia/auth/react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Link } from "@/i18n/navigation";
import { OstheliaAuth, useErrorText } from "./osthelia-auth";
import { authCardClass, formButtonClass, inputClass, labelClass } from "./styles";

export function ForgotPasswordForm() {
  return (
    <OstheliaAuth>
      <Form />
    </OstheliaAuth>
  );
}

function Form() {
  const t = useTranslations("auth.forgotPassword");
  const locale = useLocale();
  const errorText = useErrorText();
  const reset = usePasswordReset();
  const [email, setEmail] = useState("");
  const [invalid, setInvalid] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setInvalid(!email.includes("@"));
    if (!email.includes("@")) return;
    // The link in the email comes back to the reset page of this language with the token.
    await reset.request({ email: email.trim(), redirectTo: `/${locale}/reset-password` });
  }

  if (reset.requested) {
    return (
      <div className={`${authCardClass} text-center`}>
        <p className="text-[14.5px] text-neutral-200">{t("sent")}</p>
        <Link href="/login" className="mt-6 inline-block text-[13.5px] font-medium text-neutral-100 hover:text-[#e4ae22]">
          {t("backToLogin")}
        </Link>
      </div>
    );
  }

  const error = invalid ? t("error.invalid") : errorText(reset.error);
  return (
    <div className={authCardClass}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3.5" noValidate>
        <label className={labelClass}>
          <span>
            {t("emailLabel")}
            <span className="text-red-500" aria-hidden>
              {" *"}
            </span>
          </span>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
            aria-invalid={Boolean(error)}
          />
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

      <p className="mt-6 text-center text-[13.5px] text-neutral-500">
        <Link href="/login" className="font-medium text-neutral-100 hover:text-[#e4ae22]">
          {t("backToLogin")}
        </Link>
      </p>
    </div>
  );
}
