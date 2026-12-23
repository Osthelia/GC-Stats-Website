/**
 * GC-Stats - page
 *
 * Data Explorer settings: usage of the month and the user's own model keys.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Info } from "lucide-react";
import type { AppLocale } from "@/i18n/routing";
import { Link, redirect } from "@/i18n/navigation";
import { AccessNotice } from "@/components/data-explorer/access-notice";
import { ModelKeys } from "@/components/data-explorer/model-keys";
import { SettingsShell } from "@/components/settings/settings-shell";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { getExplorerAccess } from "@/lib/data-explorer/access";
import { getExplorerConfig } from "@/lib/data-explorer/config";
import { quotaTier } from "@/lib/data-explorer/config-shared";
import { hasAccountEmail, listKeys } from "@/lib/data-explorer/keys";
import { getQuotaStatus } from "@/lib/data-explorer/quota";
import { getCurrentUserId } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as AppLocale, namespace: "dataExplorer.keys" });
  return { title: t("title") };
}

export default async function DataExplorerSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale as AppLocale);

  const access = await getExplorerAccess();
  // Keys belong to an account, even when the Data Explorer is public.
  if (access.ok ? !access.userId : access.reason === "signedOut") {
    redirect({ href: "/login", locale: locale as AppLocale });
    return null;
  }

  const userId = access.ok ? access.userId : null;
  const included = access.ok ? quotaTier(access.tier) : null;
  const [keys, quota, hasEmail] =
    userId && included
      ? await Promise.all([listKeys({ userId }), getQuotaStatus(userId, (await getExplorerConfig()).quotas[included]), hasAccountEmail(userId)])
      : [[], null, true];
  // Someone the Data Explorer is closed to can still remove the keys they stored.
  const ownerId = access.ok ? null : await getCurrentUserId();
  const storedKeys = ownerId ? await listKeys({ userId: ownerId }) : [];
  const t = await getTranslations({ locale: locale as AppLocale, namespace: "dataExplorer.keys" });

  return (
    <SettingsShell
      active="data-explorer"
      title={
        <>
          {t("title")}
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger type="button" aria-label={t("help")} className="text-neutral-500 transition-colors hover:text-neutral-200 active:scale-90">
                <Info className="size-4" />
              </TooltipTrigger>
              <TooltipContent className="max-w-xs text-[12.5px] font-normal">{t("help")}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </>
      }
      subtitle={t("subtitle")}
    >
      {!access.ok ? (
        <div className="space-y-6">
          <AccessNotice reason={access.reason} callbackUrl="/settings/data-explorer" />
          {storedKeys.length > 0 && <ModelKeys keys={storedKeys} removeOnly />}
        </div>
      ) : (
        <div className="space-y-6">
          {quota && (
            <dl className="flex flex-wrap gap-8 rounded-2xl border border-neutral-800 bg-[var(--gcs-surface)] px-5 py-4">
              <div>
                <dt className="text-[12px] font-semibold tracking-wide text-neutral-500 uppercase">{t("platformUsage")}</dt>
                <dd className="mt-1 text-lg font-semibold text-neutral-50 tabular-nums">
                  {quota.used} / {quota.share}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] font-semibold tracking-wide text-neutral-500 uppercase">{t("personalUsage")}</dt>
                <dd className="mt-1 text-lg font-semibold text-neutral-50 tabular-nums">{quota.personalUsed}</dd>
              </div>
              {quota.organizations.map((org) => (
                <div key={org.organizationId}>
                  <dt className="text-[12px] font-semibold tracking-wide text-neutral-500 uppercase">{t("orgRemaining", { name: org.name })}</dt>
                  <dd className="mt-1 text-lg font-semibold text-neutral-50 tabular-nums">{org.platformRemaining}</dd>
                </div>
              ))}
            </dl>
          )}
          {!hasEmail && (
            <div role="alert" className="rounded-2xl border border-red-500/30 bg-red-500/10 px-5 py-4 text-sm text-red-300">
              <p>{t("errors.email")}</p>
              <Link href="/settings/account" className="mt-2 inline-block font-semibold underline transition-opacity active:opacity-70">
                {t("addEmail")}
              </Link>
            </div>
          )}
          <ModelKeys keys={keys} />
        </div>
      )}
    </SettingsShell>
  );
}
