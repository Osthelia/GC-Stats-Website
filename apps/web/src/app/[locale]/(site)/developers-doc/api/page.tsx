/**
 * GC-Stats - page
 *
 * On site API reference.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getTranslations } from "next-intl/server";
import { ArrowLeft, KeyRound } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ApiExplorer } from "@/components/api-docs/api-explorer";
import { listApiOperations } from "@/lib/api-docs/operations";
import { publicGames } from "@/lib/public-games";
import { staticTitleMetadata } from "@/lib/page-metadata";

export const generateMetadata = staticTitleMetadata("apiDocs.title");

export default async function ApiReferencePage() {
  const t = await getTranslations("apiDocs");
  const tGuide = await getTranslations("apiGuide");
  // The API answers 404 for a game that is not public yet, its endpoints are not listed either.
  const games: readonly string[] = publicGames();
  const operations = listApiOperations().filter((operation) => games.includes(operation.game));

  return (
    <div className="mx-auto max-w-[clamp(1500px,88vw,2400px)] space-y-6 px-6 py-9 pb-[72px]">
      <Link
        href="/developers-doc"
        className="inline-flex w-fit items-center gap-1.5 text-xs font-semibold tracking-wide text-neutral-500 uppercase transition-colors hover:text-[#e4ae22] active:opacity-70"
      >
        <ArrowLeft className="size-3.5" />
        {t("back")}
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="mb-2 text-[28px] font-bold tracking-tight text-neutral-50">{t("title")}</h1>
          <p className="max-w-2xl text-[14.5px] text-neutral-400">{t("subtitle")}</p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/developers-doc/guide"
            className="inline-flex items-center gap-2 rounded-[9px] border border-neutral-700 bg-[var(--gcs-surface-2)] px-3.5 py-2 text-[13px] font-semibold text-neutral-200 transition-all hover:bg-[var(--gcs-hover)] active:scale-[0.97]"
          >
            {tGuide("card.title")}
          </Link>
          <a
            href="/api/openapi.json"
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-2 rounded-[9px] border border-neutral-700 bg-[var(--gcs-surface-2)] px-3.5 py-2 text-[13px] font-semibold text-neutral-200 transition-all hover:bg-[var(--gcs-hover)] active:scale-[0.97]"
          >
            openapi.json
          </a>
          <Link
            href="/settings/api"
            className="inline-flex items-center gap-2 rounded-[9px] bg-[#e4ae22] px-3.5 py-2 text-[13px] font-semibold text-[#0e0e0e] transition-all hover:bg-[#f0bc33] active:scale-[0.97]"
          >
            <KeyRound className="size-4" />
            {t("getKey")}
          </Link>
        </div>
      </div>
      <ApiExplorer operations={operations} />
    </div>
  );
}
