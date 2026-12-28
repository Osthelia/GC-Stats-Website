/**
 * GC-Stats - data-explorer copy-query
 *
 * Copies the query that ran, as an API call or as its JSON body.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Copy, Info, Terminal } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Link } from "@/i18n/navigation";
import { postCurl } from "@/lib/api-docs/curl";
import type { ExplorerQuery } from "@/lib/data-explorer/types";

const BUTTON =
  "inline-flex items-center gap-1.5 rounded-[9px] border border-neutral-700 px-3 py-2 text-[12.5px] font-semibold text-neutral-300 transition-all hover:border-[#e4ae22]/60 active:scale-[0.97]";

export function CopyQuery({ query }: { query: ExplorerQuery }) {
  const t = useTranslations("dataExplorer.copy");

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("copied"));
    } catch {
      toast.error(t("failed"));
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => copy(postCurl(`${window.location.origin}/api/valorant/v3/data-explorer/query`, JSON.stringify(query)))}
        className={BUTTON}
      >
        <Terminal className="size-3.5" />
        {t("curl")}
      </button>
      <button type="button" onClick={() => copy(JSON.stringify(query, null, 2))} className={BUTTON}>
        <Copy className="size-3.5" />
        {t("json")}
      </button>
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger type="button" aria-label={t("help")} className="text-neutral-500 transition-colors hover:text-[#e4ae22] active:scale-90">
            <Info className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent>{t("help")}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <Link
        href="/developers-doc/api"
        className="text-[12.5px] font-semibold text-neutral-400 underline transition-opacity hover:text-[#e4ae22] active:opacity-70"
      >
        {t("docs")}
      </Link>
    </div>
  );
}
