/**
 * GC-Stats - data-explorer access-notice
 *
 * Shown in place of a Data Explorer page to someone who cannot use it.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getTranslations } from "next-intl/server";
import { Lock } from "lucide-react";
import { Link } from "@/i18n/navigation";
import type { ExplorerAccess } from "@/lib/data-explorer/access";

export async function AccessNotice({ reason, callbackUrl }: { reason: Extract<ExplorerAccess, { ok: false }>["reason"]; callbackUrl: string }) {
  const t = await getTranslations("dataExplorer.access");
  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border border-neutral-800 bg-[var(--gcs-surface)] px-6 py-10 text-center">
      <span className="flex size-11 items-center justify-center rounded-xl border border-neutral-800 bg-[var(--gcs-surface-2)] text-[#e4ae22]">
        <Lock className="size-5" />
      </span>
      <div className="flex max-w-md flex-col gap-1.5">
        <h2 className="text-base font-semibold text-neutral-50">{t(`${reason}.title`)}</h2>
        <p className="text-sm leading-relaxed text-neutral-400">{t(`${reason}.text`)}</p>
      </div>
      {reason === "signedOut" && (
        <Link
          href={{ pathname: "/login", query: { callbackUrl } }}
          className="rounded-[9px] bg-[#e4ae22] px-4 py-2 text-[13px] font-semibold text-[#0e0e0e] transition-all hover:bg-[#f0bc33] active:scale-[0.97]"
        >
          {t("login")}
        </Link>
      )}
    </div>
  );
}
