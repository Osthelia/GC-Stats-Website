/**
 * GC-Stats - page
 *
 * Data Explorer query builder, open according to the access mode.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Sparkles } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { AccessNotice } from "@/components/data-explorer/access-notice";
import { ExplorerBuilder } from "@/components/data-explorer/builder";
import { getExplorerAccess } from "@/lib/data-explorer/access";
import { getExplorerSchema } from "@/lib/data-explorer/cube";
import { logExplorerError } from "@/lib/data-explorer/errors";
import type { ExplorerSchema } from "@/lib/data-explorer/types";
import type { AppLocale } from "@/i18n/routing";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as AppLocale, namespace: "dataExplorer" });
  return { title: `${t("builderTitle")} · ${t("title")}`, robots: { index: false } };
}

export default async function DataExplorerBuilderPage() {
  const t = await getTranslations("dataExplorer");
  const access = await getExplorerAccess();

  let schema: ExplorerSchema | null = null;
  let requestId: string | null = null;
  if (access.ok) {
    try {
      schema = await getExplorerSchema();
    } catch (error) {
      requestId = await logExplorerError("schema", access.userId, null, error);
    }
  }

  return (
    <div className="mx-auto max-w-[clamp(1100px,88vw,1800px)] space-y-6 px-6 py-12">
      <div className="flex flex-col gap-2">
        <p className="text-xs font-semibold tracking-wide text-[#e4ae22] uppercase">{t("title")}</p>
        <h1 className="text-3xl font-bold tracking-tight text-neutral-50">{t("builderTitle")}</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-neutral-400">{t("builderSubtitle")}</p>
      </div>

      {access.ok && (
        <Link
          href="/data-explorer"
          className="inline-flex items-center gap-1.5 rounded-[9px] border border-neutral-700 px-3 py-2 text-[12.5px] font-semibold text-neutral-300 transition-all hover:border-[#e4ae22]/60 active:scale-[0.97]"
        >
          <Sparkles className="size-3.5" />
          {t("askTitle")}
        </Link>
      )}

      {!access.ok ? (
        <AccessNotice reason={access.reason} callbackUrl="/data-explorer/builder" />
      ) : schema ? (
        <ExplorerBuilder schema={schema} />
      ) : (
        <div role="alert" className="rounded-2xl border border-red-500/30 bg-red-500/10 px-5 py-4 text-sm text-red-300">
          <p>{t("errors.unavailable")}</p>
          <p className="mt-1 text-xs text-red-300/70">{t("errors.reference", { id: requestId ?? "-" })}</p>
        </div>
      )}
    </div>
  );
}
