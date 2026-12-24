/**
 * GC-Stats - register-form
 *
 * The registration page. Creates the account at Osthelia ID.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useSignIn, useSignUp } from "@osthelia/auth/react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import { ProviderButtons } from "@/components/auth/provider-buttons";
import { PasswordInput } from "@/components/ui/password-input";
import { Link, useRouter } from "@/i18n/navigation";
import { OstheliaAuth, useErrorText } from "./osthelia-auth";
import { authCardClass, fieldErrorClass, formButtonClass, inputClass, labelClass } from "./styles";

type Fields = "name" | "username" | "email" | "password" | "passwordConfirmation";

const USERNAME_CODES = ["USERNAME_TOO_SHORT", "USERNAME_TOO_LONG", "INVALID_USERNAME", "INVALID_DISPLAY_USERNAME", "USERNAME_IS_ALREADY_TAKEN"];
const EMAIL_CODES = ["INVALID_EMAIL", "USER_ALREADY_EXISTS", "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"];
const PASSWORD_CODES = ["PASSWORD_TOO_SHORT", "PASSWORD_TOO_LONG"];

function RequiredMark() {
  return (
    <span className="text-red-500" aria-hidden>
      {" *"}
    </span>
  );
}

export function RegisterForm({ callbackUrl }: { callbackUrl?: string }) {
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
  const { signUp, pending, error } = useSignUp();
  const social = useSignIn();
  const [values, setValues] = useState<Record<Fields, string>>({ name: "", username: "", email: "", password: "", passwordConfirmation: "" });
  const [missing, setMissing] = useState<Partial<Record<Fields, string>>>({});
  const [created, setCreated] = useState<{ signedIn: boolean } | null>(null);

  const set = (field: Fields) => (event: { target: { value: string } }) => setValues((previous) => ({ ...previous, [field]: event.target.value }));

  // Signed in by the sign-up: show the note a moment, then go on, as the page it replaces did.
  useEffect(() => {
    if (!created?.signedIn) return;
    const timer = setTimeout(() => {
      router.push(callbackUrl ?? "/");
      router.refresh();
    }, 2500);
    return () => clearTimeout(timer);
  }, [created, callbackUrl, router]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const problems: Partial<Record<Fields, string>> = {};
    if (!values.name.trim()) problems.name = t("error.name.required");
    if (!values.username.trim()) problems.username = t("error.username.required");
    if (!values.email.trim()) problems.email = t("error.email.required");
    if (!values.password) problems.password = t("error.password.required");
    else if (values.password !== values.passwordConfirmation) problems.passwordConfirmation = t("error.passwordConfirmation.mismatch");
    setMissing(problems);
    if (Object.keys(problems).length > 0) return;

    const result = await signUp({
      name: values.name.trim(),
      username: values.username.trim(),
      email: values.email.trim(),
      password: values.password,
      callbackURL: `/${locale}${callbackUrl ?? ""}`,
    });
    if (!result.error) setCreated({ signedIn: Boolean(result.data && "token" in result.data && result.data.token) });
  }

  if (created) {
    return (
      <div className={`${authCardClass} text-center`}>
        <p className="text-[14.5px] text-[#7cc48a]">{t("verificationEmailSent")}</p>
        {!created.signedIn && (
          <Link href="/login" className="mt-6 inline-block text-[13.5px] font-medium text-neutral-100 hover:text-[#e4ae22]">
            {t("login.title")}
          </Link>
        )}
      </div>
    );
  }

  // The error belongs next to the field the code is about; anything else goes above the button.
  const code = error?.code ?? "";
  const place = USERNAME_CODES.includes(code) ? "username" : EMAIL_CODES.includes(code) ? "email" : PASSWORD_CODES.includes(code) ? "password" : null;
  const fieldError = (field: Fields) => missing[field] ?? (place === field ? errorText(error) : null);
  const formError = place ? null : errorText(error ?? social.error);

  return (
    <div className={authCardClass}>
      <ProviderButtons
        callbackUrl={callbackUrl}
        onSelect={(provider) => social.withSocial({ provider, callbackURL: `/${locale}${callbackUrl ?? ""}`, errorCallbackURL: `/${locale}/register` })}
      />

      <div className="my-5 flex items-center gap-3 text-[12.5px] text-neutral-500">
        <span className="h-px flex-1 bg-neutral-800" />
        {t("orEmail")}
        <span className="h-px flex-1 bg-neutral-800" />
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-3.5" noValidate>
        <label className={labelClass}>
          <span>
            {t("nameLabel")}
            <RequiredMark />
          </span>
          <input type="text" autoComplete="name" value={values.name} onChange={set("name")} className={inputClass} aria-invalid={Boolean(fieldError("name"))} />
          {fieldError("name") && <span className={fieldErrorClass}>{fieldError("name")}</span>}
        </label>

        <label className={labelClass}>
          <span>
            {t("usernameLabel")}
            <RequiredMark />
          </span>
          <input
            type="text"
            autoComplete="username"
            value={values.username}
            onChange={set("username")}
            className={inputClass}
            aria-invalid={Boolean(fieldError("username"))}
          />
          {fieldError("username") ? (
            <span className={fieldErrorClass}>{fieldError("username")}</span>
          ) : (
            <span className="text-[12px] text-neutral-500">{t("usernameHint")}</span>
          )}
        </label>

        <label className={labelClass}>
          <span>
            {t("emailLabel")}
            <RequiredMark />
          </span>
          <input
            type="email"
            autoComplete="email"
            value={values.email}
            onChange={set("email")}
            className={inputClass}
            aria-invalid={Boolean(fieldError("email"))}
          />
          {fieldError("email") && <span className={fieldErrorClass}>{fieldError("email")}</span>}
        </label>

        <label className={labelClass}>
          <span>
            {t("passwordLabel")}
            <RequiredMark />
          </span>
          <PasswordInput
            autoComplete="new-password"
            value={values.password}
            onChange={set("password")}
            className={inputClass}
            aria-invalid={Boolean(fieldError("password"))}
          />
          {fieldError("password") ? (
            <span className={fieldErrorClass}>{fieldError("password")}</span>
          ) : (
            <span className="text-[12px] text-neutral-500">{t("passwordHint")}</span>
          )}
        </label>

        <label className={labelClass}>
          <span>
            {t("passwordConfirmationLabel")}
            <RequiredMark />
          </span>
          <PasswordInput
            autoComplete="new-password"
            value={values.passwordConfirmation}
            onChange={set("passwordConfirmation")}
            className={inputClass}
            aria-invalid={Boolean(fieldError("passwordConfirmation"))}
          />
          {fieldError("passwordConfirmation") && <span className={fieldErrorClass}>{fieldError("passwordConfirmation")}</span>}
        </label>

        {formError && (
          <p role="alert" className="text-[13px] text-[#e08585]">
            {formError}
          </p>
        )}

        <button type="submit" disabled={pending} className={formButtonClass}>
          {pending ? "…" : t("submitRegister")}
        </button>
      </form>

      <p className="mt-6 text-center text-[13.5px] text-neutral-500">
        {t("haveAccount")}{" "}
        <Link href="/login" className="font-medium text-neutral-100 hover:text-[#e4ae22]">
          {t("login.title")}
        </Link>
      </p>
    </div>
  );
}
