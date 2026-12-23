/**
 * GC-Stats - password-confirm
 *
 * Osthelia ID asks for the password before anything that adds a way into the account: linking an account, a new email
 * or a new passkey. Accounts without a password confirm with a recent sign-in instead, so they skip the dialog.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import type { Confirmation } from "@osthelia/auth/client";
import { useTranslations } from "next-intl";
import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { PasswordInput } from "@/components/ui/password-input";
import { useErrorText } from "./osthelia-auth";
import { inputClass, labelClass, primaryButtonClass } from "./styles";

type ErrorValue = Parameters<ReturnType<typeof useErrorText>>[0];
/** An action that takes the confirmation and reports whether it failed. */
export type ConfirmedAction = (confirmation: Confirmation) => Promise<{ error?: ErrorValue | null } | void>;

const PasswordConfirmContext = createContext<(action: ConfirmedAction) => void>((action) => void action({}));

/** Runs an action after the password was entered, or right away for an account without one. */
export const usePasswordConfirm = () => useContext(PasswordConfirmContext);

export function PasswordConfirmProvider({ hasPassword, children }: { hasPassword: boolean; children: ReactNode }) {
  const t = useTranslations("accountSettings.twoFactor");
  const errorText = useErrorText();
  const [action, setAction] = useState<ConfirmedAction | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<ErrorValue | null>(null);
  const [pending, setPending] = useState(false);

  function confirm(next: ConfirmedAction) {
    if (!hasPassword) return void next({});
    setPassword("");
    setError(null);
    setAction(() => next);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!action || !password) return;
    setPending(true);
    const result = await action({ password });
    setPending(false);
    if (result?.error) setError(result.error);
    else setAction(null);
  }

  useEffect(() => {
    if (!action) return;
    const onKeyDown = (event: KeyboardEvent) => event.key === "Escape" && setAction(null);
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [action]);

  const message = errorText(error);
  return (
    <PasswordConfirmContext.Provider value={confirm}>
      {children}
      {action && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4" onClick={() => setAction(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("confirmPasswordLabel")}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-[440px] rounded-2xl border border-neutral-800 bg-[var(--gcs-surface-3)] p-6 shadow-[0_22px_50px_rgba(0,0,0,.72)]"
          >
            <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
              <label className={labelClass}>
                {t("confirmPasswordLabel")}
                <PasswordInput
                  autoFocus
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={Boolean(message)}
                  className={inputClass}
                />
              </label>
              {message && (
                <p role="alert" className="text-[13.5px] text-[#e08585]">
                  {message}
                </p>
              )}
              <div className="flex items-center gap-3">
                <button type="submit" disabled={pending || !password} className={primaryButtonClass}>
                  {t("confirm")}
                </button>
                <button
                  type="button"
                  onClick={() => setAction(null)}
                  className="text-[13.5px] font-medium text-neutral-400 transition-colors hover:text-neutral-200"
                >
                  {t("cancel")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </PasswordConfirmContext.Provider>
  );
}
