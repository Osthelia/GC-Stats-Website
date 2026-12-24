/**
 * GC-Stats - login-form
 *
 * The login page: password, passkey and social sign-in, then the two-factor step. Signs in through Osthelia ID.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useSignIn } from "@osthelia/auth/react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import { PasskeyIcon } from "@/components/icons/brand-icons";
import { ProviderButtons } from "@/components/auth/provider-buttons";
import { PasswordInput } from "@/components/ui/password-input";
import { Link, useRouter } from "@/i18n/navigation";
import { OstheliaAuth, useErrorText } from "./osthelia-auth";
import { authCardClass, fieldErrorClass, formButtonClass, inputClass, labelClass } from "./styles";

// A passkey that was cancelled or not found: the browser had none for this site, which is what a passkey from before
// the move to Osthelia accounts looks like.
const NO_PASSKEY_CODES = ["AUTH_CANCELLED", "PASSKEY_NOT_FOUND", "AUTHENTICATION_FAILED"];

export function LoginForm({ callbackUrl }: { callbackUrl?: string }) {
  return (
    <OstheliaAuth>
      <Form callbackUrl={callbackUrl} />
    </OstheliaAuth>
  );
}

function Form({ callbackUrl }: { callbackUrl?: string }) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const router = useRouter();
  const errorText = useErrorText();
  const signIn = useSignIn();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  const [required, setRequired] = useState<{ email?: boolean; password?: boolean }>({});
  const [passkeyMissing, setPasskeyMissing] = useState(false);

  useEffect(() => {
    if (!signIn.user) return;
    router.push(callbackUrl ?? "/");
    router.refresh();
  }, [signIn.user, callbackUrl, router]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const missing = { email: !email.trim(), password: !password };
    setRequired(missing);
    if (missing.email || missing.password) return;
    setPasskeyMissing(false);
    await signIn.withEmail({ email: email.trim(), password });
  }

  async function handleCode(event: FormEvent) {
    event.preventDefault();
    await (useRecoveryCode ? signIn.verifyBackupCode({ code: code.trim() }) : signIn.verifyTotp({ code: code.trim() }));
  }

  async function handlePasskey() {
    setPasskeyMissing(false);
    const result = await signIn.withPasskey();
    if (result.error?.code && NO_PASSKEY_CODES.includes(result.error.code)) setPasskeyMissing(true);
  }

  const error = errorText(signIn.error);

  if (signIn.step === "twoFactor") {
    return (
      <div className={authCardClass}>
        <h2 className="mb-1 text-[17px] font-semibold text-neutral-50">{t("twoFactor.title")}</h2>
        <p className="mb-5 text-[13.5px] leading-[1.6] text-neutral-400">{useRecoveryCode ? t("twoFactor.recoveryDescription") : t("twoFactor.description")}</p>
        <form onSubmit={handleCode} className="flex flex-col gap-3.5" noValidate>
          <label className={labelClass}>
            {useRecoveryCode ? t("twoFactor.recoveryCodeLabel") : t("twoFactor.codeLabel")}
            <input
              type="text"
              inputMode={useRecoveryCode ? undefined : "numeric"}
              autoComplete={useRecoveryCode ? "off" : "one-time-code"}
              autoFocus
              maxLength={useRecoveryCode ? undefined : 6}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className={inputClass}
              aria-invalid={Boolean(error)}
            />
          </label>
          {error && (
            <p role="alert" className="text-[13px] text-[#e08585]">
              {error}
            </p>
          )}
          <button type="submit" disabled={signIn.pending} className={formButtonClass}>
            {signIn.pending ? "…" : t("twoFactor.submit")}
          </button>
          <button
            type="button"
            onClick={() => {
              setUseRecoveryCode((value) => !value);
              setCode("");
            }}
            className="text-[13px] font-medium text-neutral-400 transition-colors hover:text-neutral-100"
          >
            {useRecoveryCode ? t("twoFactor.useCodeInstead") : t("twoFactor.useRecoveryCodeInstead")}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className={authCardClass}>
      <ProviderButtons
        callbackUrl={callbackUrl}
        onSelect={(provider) => signIn.withSocial({ provider, callbackURL: `/${locale}${callbackUrl ?? ""}`, errorCallbackURL: `/${locale}/login` })}
      />

      <div className="my-5 flex items-center gap-3 text-[12.5px] text-neutral-500">
        <span className="h-px flex-1 bg-neutral-800" />
        {t("orEmail")}
        <span className="h-px flex-1 bg-neutral-800" />
      </div>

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
            autoComplete="username webauthn"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
            aria-invalid={required.email}
          />
          {required.email && <span className={fieldErrorClass}>{t("error.email.required")}</span>}
        </label>

        <label className={labelClass}>
          <span>
            {t("passwordLabel")}
            <span className="text-red-500" aria-hidden>
              {" *"}
            </span>
          </span>
          <PasswordInput
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
            aria-invalid={required.password}
          />
          {required.password && <span className={fieldErrorClass}>{t("error.password.required")}</span>}
          <Link href="/forgot-password" className="self-end text-[12.5px] font-medium text-neutral-400 hover:text-[#e4ae22]">
            {t("forgotPasswordLink")}
          </Link>
        </label>

        {error && !passkeyMissing && (
          <p role="alert" className="text-[13px] text-[#e08585]">
            {error}
          </p>
        )}

        <button type="submit" disabled={signIn.pending} className={formButtonClass}>
          {signIn.pending ? "…" : t("submitLogin")}
        </button>

        <button
          type="button"
          onClick={handlePasskey}
          disabled={signIn.pending}
          className="flex items-center justify-center gap-2 rounded-[9px] border border-neutral-700 py-3 text-[14px] font-medium text-neutral-200 transition-colors hover:border-neutral-600 hover:bg-[var(--gcs-hover)] disabled:opacity-60"
        >
          <PasskeyIcon className="h-[17px] w-[17px]" />
          {t("passkey")}
        </button>
        {passkeyMissing && (
          <p role="status" className="text-[13px] leading-[1.6] text-amber-400/90">
            {t("passkeyHint")}
          </p>
        )}
      </form>

      <p className="mt-6 text-center text-[13.5px] text-neutral-500">
        {t("noAccount")}{" "}
        <Link href="/register" className="font-medium text-neutral-100 hover:text-[#e4ae22]">
          {t("register.title")}
        </Link>
      </p>
    </div>
  );
}
