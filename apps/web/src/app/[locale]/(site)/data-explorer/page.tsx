/**
 * GC-Stats - page
 *
 * Data Explorer: a question in plain language, for early access users.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BookOpen, KeyRound, SlidersHorizontal } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { AccessNotice } from "@/components/data-explorer/access-notice";
import { ExplorerAsk, type PayerOption } from "@/components/data-explorer/ask";
import { getExplorerAccess } from "@/lib/data-explorer/access";
import { getExplorerConfig } from "@/lib/data-explorer/config";
import { quotaTier } from "@/lib/data-explorer/config-shared";
import { listKeys, type OwnKey } from "@/lib/data-explorer/keys";
import { getQuotaStatus } from "@/lib/data-explorer/quota";
import { MODEL_PROVIDER_NAMES } from "@/lib/data-explorer/types";
import type { AppLocale } from "@/i18n/routing";

export const dynamic = "force-dynamic";

const SIDE_LINK =
  "inline-flex items-center gap-1.5 rounded-[9px] border border-neutral-700 px-3 py-2 text-[12.5px] font-semibold text-neutral-300 transition-all hover:border-[#e4ae22]/60 active:scale-[0.97]";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as AppLocale, namespace: "dataExplorer" });
  return { title: `${t("askTitle")} · ${t("title")}`, robots: { index: false } };
}

export default async function DataExplorerPage() {
  const t = await getTranslations("dataExplorer");
  const access = await getExplorerAccess();
  // Questions need an account, the builder may not.
  const userId = access.ok ? access.userId : null;
  const included = access.ok ? quotaTier(access.tier) : null;
  const [quota, keys] =
    userId && included ? await Promise.all([getQuotaStatus(userId, (await getExplorerConfig()).quotas[included]), listKeys({ userId })]) : [null, []];

  // The preferred key comes right after the included questions.
  const keyOptions = (list: OwnKey[], status: string, available: boolean): PayerOption["keys"] =>
    [...list]
      .sort((a, b) => Number(b.active) - Number(a.active))
      .map((k) => ({
        value: k.provider,
        label: k.provider === "custom" ? t("keys.customName") : (MODEL_PROVIDER_NAMES.find((p) => p.id === k.provider)?.name ?? k.provider),
        // Still selectable: it works again once topped up.
        status: k.status === "ok" ? status : t(`keys.status.${k.status}`),
        available,
      }));

  const payers: PayerOption[] = [];
  if (quota) {
    for (const org of quota.organizations) {
      const status = org.keyRemaining === null ? t("ask.orgKeyStatus") : t("ask.orgKeyRemaining", { remaining: org.keyRemaining });
      payers.push({
        value: org.organizationId,
        label: org.name,
        keys: [
          {
            value: "included",
            label: t("ask.included"),
            status: quota.budgetSpent ? t("ask.budgetSpent") : t("ask.orgRemaining", { name: org.name, remaining: org.platformRemaining }),
            available: !quota.budgetSpent && org.platformRemaining > 0,
          },
          ...keyOptions(org.keys, status, org.keyRemaining !== 0),
        ],
      });
    }
    const left = Math.max(quota.share - quota.used, 0);
    payers.push({
      value: "personal",
      label: t("ask.personal"),
      keys: [
        {
          value: "included",
          label: t("ask.included"),
          status: quota.budgetSpent ? t("ask.budgetSpent") : t("ask.remaining", { remaining: left, share: quota.share }),
          available: !quota.budgetSpent && left > 0,
        },
        ...keyOptions(keys, t("ask.ownKeyStatus"), true),
      ],
    });
  }

  return (
    <div className="mx-auto max-w-[clamp(1100px,88vw,1800px)] space-y-6 px-6 py-12">
      <div className="flex flex-col gap-2">
        <p className="text-xs font-semibold tracking-wide text-[#e4ae22] uppercase">{t("title")}</p>
        <h1 className="text-3xl font-bold tracking-tight text-neutral-50">{t("askTitle")}</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-neutral-400">{t("askSubtitle")}</p>
      </div>

      {!access.ok || !userId ? (
        <>
          <AccessNotice reason={access.ok ? "signedOut" : access.reason} callbackUrl="/data-explorer" />
          {access.ok && (
            <Link href="/data-explorer/builder" className={SIDE_LINK}>
              <SlidersHorizontal className="size-3.5" />
              {t("builderTitle")}
            </Link>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/data-explorer/builder" className={SIDE_LINK}>
              <SlidersHorizontal className="size-3.5" />
              {t("builderTitle")}
            </Link>
            <Link href="/settings/data-explorer" className={SIDE_LINK}>
              <KeyRound className="size-3.5" />
              {t("ask.manageKeys")}
            </Link>
            <Link href="/data-explorer/help" className={SIDE_LINK}>
              <BookOpen className="size-3.5" />
              {t("docs.title")}
            </Link>
          </div>
          <ExplorerAsk payers={payers} />
        </>
      )}
    </div>
  );
}
