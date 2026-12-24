/**
 * GC-Stats - organization-claim-button
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { InfoIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { claimOrganization, type ClaimResult } from "@/actions/organization-claim";

const buttonClass =
  "rounded-lg border border-[#5c4c22] bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-[#e4ae22] transition-colors hover:bg-white/10 active:scale-95";
const inputClass =
  "w-full rounded-[9px] border border-neutral-800 bg-[var(--gcs-surface-2)] px-3 py-2 text-[14px] text-neutral-50 outline-none focus:border-[#e4ae22] aria-invalid:border-[#e08585]";

export function OrganizationClaimButton({ organizationId, signedIn }: { organizationId: number; signedIn: boolean }) {
  const t = useTranslations("organizationPage.claim");
  const proofId = useId();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [proofUrl, setProofUrl] = useState("");
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<ClaimResult | null>(null);

  if (!signedIn) {
    return (
      <Link href="/login" className={buttonClass}>
        {t("signIn")}
      </Link>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setResult(null);
    setPending(true);
    try {
      setResult(await claimOrganization(organizationId, proofUrl, message));
    } catch {
      setResult({ ok: false, error: "unavailable" });
    } finally {
      setPending(false);
    }
  }

  const errors = result && !result.ok ? result.fieldErrors : undefined;
  const fieldError = (error: string | undefined) =>
    error && (
      <span role="alert" className="text-[13px] text-[#e08585]">
        {t(`error.${error}`)}
      </span>
    );

  return (
    <>
      <button type="button" className={buttonClass} onClick={() => setOpen(true)}>
        {t("button")}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[440px] rounded-2xl border border-neutral-800 bg-[var(--gcs-surface-3)] p-6 text-neutral-50 ring-0">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-semibold text-neutral-50">{t("title")}</DialogTitle>
          </DialogHeader>
          {result?.ok ? (
            <p className="text-[14px] text-[#7cc48a]">{t("success")}</p>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
              <p className="text-[13.5px] text-neutral-400">{t("description")}</p>
              <div className="flex flex-col gap-1.5">
                <span className="flex items-center gap-1 text-[13px] text-neutral-400">
                  <label htmlFor={proofId}>{t("proof")}</label>
                  <span className="text-[#e08585]">*</span>
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger
                        type="button"
                        aria-label={t("proofHelp")}
                        className="cursor-pointer rounded-full transition-all hover:text-[#e4ae22] active:scale-90"
                      >
                        <InfoIcon className="size-3.5" />
                      </TooltipTrigger>
                      <TooltipContent>{t("proofHelp")}</TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </span>
                <input
                  id={proofId}
                  type="url"
                  value={proofUrl}
                  onChange={(e) => setProofUrl(e.target.value)}
                  aria-invalid={!!errors?.proofUrl}
                  className={inputClass}
                />
                {fieldError(errors?.proofUrl)}
              </div>
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] text-neutral-400">{t("message")}</span>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={3}
                  maxLength={1000}
                  aria-invalid={!!errors?.message}
                  className={inputClass}
                />
                {fieldError(errors?.message)}
              </label>
              {fieldError(result && !result.ok ? result.error : undefined)}
              <button
                type="submit"
                disabled={pending}
                className="self-start rounded-[9px] bg-[#e4ae22] px-5 py-2.5 text-[14px] font-semibold text-[#0e0e0e] transition-colors hover:bg-[#c9981d] active:bg-[#b3860f] disabled:opacity-60"
              >
                {pending ? t("submitting") : t("submit")}
              </button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
