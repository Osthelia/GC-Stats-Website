/**
 * GC-Stats - osthelia-organization-notice
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { RefreshCwIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

/** Tells dashboard and admin users that what they edit here is also what other apps show, or no longer is. */
export async function OstheliaOrganizationNotice({ locale, deleted = false }: { locale: string; deleted?: boolean }) {
  const t = await getTranslations({ locale, namespace: "dashboard.ostheliaOrganization" });
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-border/60 bg-muted/40 px-4 py-3 text-sm">
      <RefreshCwIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <p>
        <span className="font-semibold">{t(deleted ? "deletedTitle" : "title")}</span>{" "}
        <span className="text-muted-foreground">{t(deleted ? "deletedDescription" : "description")}</span>
      </p>
    </div>
  );
}
