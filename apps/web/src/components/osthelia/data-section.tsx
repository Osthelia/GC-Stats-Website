/**
 * GC-Stats - data-section
 *
 * The data export and the account deletion. Both ask for a recent sign-in.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useAccountData } from "@osthelia/auth/react";
import { useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "@/i18n/navigation";
import { SettingsCard } from "@/components/settings/settings-card";
import { PasswordInput } from "@/components/ui/password-input";
import { useErrorText } from "./osthelia-auth";
import { dangerButtonClass, inputClass, secondaryButtonClass } from "./styles";

export function DataSection({ hasPassword }: { hasPassword: boolean }) {
  const t = useTranslations("accountSettings.dangerZone");
  const tPassword = useTranslations("accountSettings.twoFactor");
  const errorText = useErrorText();
  const router = useRouter();
  const account = useAccountData();
  const [password, setPassword] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const reauthentication = hasPassword ? { password } : {};

  async function handleExport() {
    const result = await account.exportData(reauthentication);
    if (result.error) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(result.data, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "osthelia-account.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleDelete(event: FormEvent) {
    event.preventDefault();
    const result = await account.deleteAccount(reauthentication);
    if (result.error) return;
    router.push("/");
    router.refresh();
  }

  useEffect(() => {
    if (!deleteOpen) return;
    const onKeyDown = (event: KeyboardEvent) => event.key === "Escape" && setDeleteOpen(false);
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [deleteOpen]);

  const error = errorText(account.error);
  const passwordField = hasPassword && (
    <label className="flex flex-col gap-1.5 text-[13px] text-neutral-400">
      {tPassword("confirmPasswordLabel")}
      <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
    </label>
  );

  return (
    <SettingsCard heading={t("heading")} description={t("description")}>
      <div className="flex flex-col gap-4">
        {passwordField}
        {error && !deleteOpen && (
          <p role="alert" className="text-[13px] text-[#e08585]">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={handleExport} disabled={account.pending} className={secondaryButtonClass}>
            {t("export")}
          </button>
          <button type="button" onClick={() => setDeleteOpen(true)} className={dangerButtonClass}>
            {t("delete")}
          </button>
        </div>
      </div>

      {deleteOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4" onClick={() => setDeleteOpen(false)}>
          <div
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-[440px] rounded-2xl border border-neutral-800 bg-[var(--gcs-surface-3)] p-6 shadow-[0_22px_50px_rgba(0,0,0,.72)]"
          >
            <form onSubmit={handleDelete} noValidate className="flex flex-col gap-4">
              <h2 className="text-[15px] font-semibold text-neutral-50">{t("deleteDialog.title")}</h2>
              <p className="text-[13.5px] leading-[1.6] text-neutral-400">{t("deleteDialog.warning")}</p>
              {passwordField}
              {error && (
                <p role="alert" className="text-[13.5px] text-[#e08585]">
                  {error}
                </p>
              )}
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={account.pending}
                  className="rounded-[9px] bg-[#e08585] px-5 py-2.5 text-[14px] font-semibold text-[#0e0e0e] transition-colors hover:bg-[#d16f6f] active:bg-[#bd5f5f] disabled:opacity-60"
                >
                  {account.pending ? t("deleteDialog.submitting") : t("deleteDialog.confirm")}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteOpen(false)}
                  className="text-[13.5px] font-medium text-neutral-400 transition-colors hover:text-neutral-200"
                >
                  {t("deleteDialog.cancel")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </SettingsCard>
  );
}
