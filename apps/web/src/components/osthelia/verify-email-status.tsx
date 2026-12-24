/**
 * GC-Stats - verify-email-status
 *
 * The page the confirmation link opens. Osthelia ID confirms the address and sends the person back here.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { Loader2Icon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect } from "react";
import { Link } from "@/i18n/navigation";
import { authCardClass } from "./styles";

/**
 * `token` is on the link in the email: the browser takes it to Osthelia ID, which confirms the address and comes
 * back with `verified` or `error`.
 */
export function VerifyEmailStatus({ token, verified, error }: { token: string | null; verified: boolean; error: string | null }) {
  const t = useTranslations("auth.verifyEmail");
  const locale = useLocale();
  const redirecting = Boolean(token) && !verified && !error;

  useEffect(() => {
    if (!redirecting || !token) return;
    const callback = encodeURIComponent(`/${locale}/verify-email?verified=1`);
    window.location.replace(`/o-id/verify-email?token=${encodeURIComponent(token)}&callbackURL=${callback}`);
  }, [redirecting, token, locale]);

  const status = verified ? "success" : redirecting ? "pending" : "error";
  return (
    <div className={`${authCardClass} px-8 py-10 text-center`}>
      {status === "pending" && (
        <div className="flex flex-col items-center gap-3">
          <Loader2Icon className="size-6 animate-spin text-neutral-400" />
          <p className="text-[13.5px] text-neutral-400">{t("pending")}</p>
        </div>
      )}
      {status === "success" && <p className="text-[14.5px] text-[#7cc48a]">{t("success")}</p>}
      {status === "error" && <p className="text-[14.5px] text-[#e08585]">{t("error")}</p>}

      {status !== "pending" && (
        <Link href="/" className="mt-6 inline-block text-[13.5px] font-medium text-neutral-100 hover:text-[#e4ae22]">
          {t("backHome")}
        </Link>
      )}
    </div>
  );
}
