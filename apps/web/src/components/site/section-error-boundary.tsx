/**
 * GC-Stats - section-error-boundary
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect } from "react";
import { catchError, type ErrorInfo } from "next/error";
import { ServerCrash } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { captureBoundaryError } from "@/lib/monitoring/capture-boundary-error";

function SectionError(_props: object, { error, retry }: ErrorInfo) {
  const t = useTranslations("errors");

  useEffect(() => {
    console.error(error);
    captureBoundaryError(error as Error & { digest?: string });
  }, [error]);

  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <ServerCrash className="size-6 text-neutral-400" />
      <p className="text-base font-semibold text-neutral-50">{t("serverError.title")}</p>
      <p className="max-w-md text-sm text-neutral-400">{t("serverError.body")}</p>
      <Button variant="outline" onClick={() => retry()}>
        {t("retry")}
      </Button>
    </div>
  );
}

/** Keeps a failure inside one block of a page, the rest of the page stays usable. */
export const SectionErrorBoundary = catchError(SectionError);
