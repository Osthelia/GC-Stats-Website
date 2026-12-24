/**
 * GC-Stats - two-factor-section
 *
 * Turns two-factor authentication on and off and renews the recovery codes.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTwoFactor } from "@osthelia/auth/react";
import QRCode from "qrcode";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { SettingsCard } from "@/components/settings/settings-card";
import { PasswordInput } from "@/components/ui/password-input";
import { useErrorText } from "./osthelia-auth";
import { dangerButtonClass, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from "./styles";

type Step = "idle" | "setup" | "recovery-codes";

/** The shared secret of an authenticator URI, for people who can't scan the code. */
const secretOf = (uri: string) => new URL(uri).searchParams.get("secret") ?? "";

/** Two-factor authentication protects password sign-in, so it needs a password first. */
export function TwoFactorSection({ hasPassword, enabled, onChanged }: { hasPassword: boolean; enabled: boolean; onChanged: () => void }) {
  const t = useTranslations("accountSettings.twoFactor");
  const errorText = useErrorText();
  const twoFactor = useTwoFactor();
  const [step, setStep] = useState<Step>("idle");
  const [qr, setQr] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [action, setAction] = useState<"disable" | "regenerate" | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);

  const uri = twoFactor.setup?.totpURI;
  useEffect(() => {
    if (!uri) return;
    let current = true;
    void QRCode.toDataURL(uri, { margin: 1, width: 360 }).then((url) => current && setQr(url));
    return () => {
      current = false;
    };
  }, [uri]);

  async function handleEnable() {
    const result = await twoFactor.enable({ password });
    if (result.error) return;
    setRecoveryCodes(result.data.backupCodes);
    setPassword("");
    setStep("setup");
  }

  async function handleConfirm() {
    const result = await twoFactor.confirm({ code: code.trim() });
    if (result.error) return;
    setCode("");
    setStep("recovery-codes");
  }

  async function handleAction() {
    const result = action === "disable" ? await twoFactor.disable({ password }) : await twoFactor.regenerateBackupCodes({ password });
    if (result.error) return;
    setPassword("");
    setAction(null);
    if (action === "disable") onChanged();
    else {
      setRecoveryCodes(result.data && "backupCodes" in result.data ? result.data.backupCodes : []);
      setStep("recovery-codes");
    }
  }

  const error = errorText(twoFactor.error);
  const errorLine = error && (
    <p role="alert" className="text-[13px] text-[#e08585]">
      {error}
    </p>
  );

  if (step === "setup" && twoFactor.setup) {
    return (
      <SettingsCard heading={t("heading")}>
        <div className="flex flex-col gap-4">
          <p className="text-[13.5px] leading-[1.6] text-neutral-400">{t("setupDescription")}</p>
          {qr && (
            // A data: URL made in the browser, so next/image adds nothing.
            <img src={qr} alt={t("qrCodeAlt")} className="h-[180px] w-[180px] self-start rounded-[10px] bg-white p-2" />
          )}
          <div className="flex flex-col gap-1">
            <span className="text-[12px] text-neutral-500">{t("manualEntryLabel")}</span>
            <code className="break-all rounded-[8px] border border-neutral-800 bg-[var(--gcs-surface-2)] px-3 py-2 text-[13px] text-neutral-200 select-all">
              {secretOf(twoFactor.setup.totpURI)}
            </code>
          </div>
          <label className={labelClass}>
            {t("codeLabel")}
            <input type="text" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} className={inputClass} />
          </label>
          {errorLine}
          <div className="flex gap-3">
            <button type="button" onClick={handleConfirm} disabled={twoFactor.pending} className={primaryButtonClass}>
              {t("confirm")}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep("idle");
                setCode("");
              }}
              className="rounded-[9px] px-4 py-2.5 text-[14px] font-medium text-neutral-400 transition-colors hover:text-neutral-100"
            >
              {t("cancel")}
            </button>
          </div>
        </div>
      </SettingsCard>
    );
  }

  if (step === "recovery-codes") {
    return (
      <SettingsCard heading={t("heading")}>
        <div className="flex flex-col gap-4">
          <p className="text-[13.5px] leading-[1.6] text-neutral-400">{t("recoveryCodesDescription")}</p>
          <div className="grid grid-cols-2 gap-2 rounded-[10px] border border-neutral-800 bg-[var(--gcs-surface-2)] p-4">
            {recoveryCodes.map((recoveryCode) => (
              <code key={recoveryCode} className="text-[13.5px] text-neutral-200">
                {recoveryCode}
              </code>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setStep("idle");
              setRecoveryCodes([]);
              onChanged();
            }}
            className={`${primaryButtonClass} self-start`}
          >
            {t("recoveryCodesSaved")}
          </button>
        </div>
      </SettingsCard>
    );
  }

  return (
    <SettingsCard heading={t("heading")} description={hasPassword ? undefined : t("passwordRequiredHint")}>
      <div className="flex flex-col gap-4">
        {hasPassword && (
          <div className="flex items-center gap-2.5">
            <span className={`h-2 w-2 flex-none rounded-full ${enabled ? "bg-[#7cc48a]" : "bg-neutral-600"}`} aria-hidden="true" />
            <span className="text-[13.5px] text-neutral-300">{enabled ? t("enabled") : t("disabled")}</span>
          </div>
        )}

        {hasPassword && !enabled && (
          <div className="flex flex-col gap-3">
            <label className={labelClass}>
              {t("confirmPasswordLabel")}
              <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
            </label>
            {errorLine}
            <button type="button" onClick={handleEnable} disabled={twoFactor.pending} className={`${primaryButtonClass} self-start`}>
              {t("enable")}
            </button>
          </div>
        )}

        {hasPassword && enabled && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={() => setAction((value) => (value === "regenerate" ? null : "regenerate"))} className={secondaryButtonClass}>
                {t("regenerateRecoveryCodes")}
              </button>
              <button type="button" onClick={() => setAction((value) => (value === "disable" ? null : "disable"))} className={dangerButtonClass}>
                {t("disable")}
              </button>
            </div>

            {action && (
              <div className="flex flex-col gap-3 rounded-[10px] border border-neutral-800 p-4">
                <label className={labelClass}>
                  {t("confirmPasswordLabel")}
                  <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
                </label>
                {errorLine}
                <button type="button" onClick={handleAction} disabled={twoFactor.pending} className={`${primaryButtonClass} self-start`}>
                  {action === "disable" ? t("disable") : t("regenerateRecoveryCodes")}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </SettingsCard>
  );
}
