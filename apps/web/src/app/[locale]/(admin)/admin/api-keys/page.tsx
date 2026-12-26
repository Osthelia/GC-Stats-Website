/**
 * GC-Stats - page
 *
 * Partner API accounts and their global rate limit.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PERMISSIONS } from "@gc-stats/db";
import { ApiKeysTabs } from "@/components/admin/api-keys-tabs";
import { PartnerAccountsPanel } from "@/components/admin/partner-accounts-panel";
import { listAdminPartnerAccounts } from "@/lib/admin-partner-accounts";
import { hasAccess, requireAdminPermission } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.partnerAccounts" });
  return { title: t("title") };
}

export default async function AdminPartnerAccountsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const access = await requireAdminPermission(locale as AppLocale, PERMISSIONS.apiKeysView);
  const t = await getTranslations({ locale, namespace: "admin.partnerAccounts" });
  const tKeys = await getTranslations({ locale, namespace: "admin.apiKeys" });
  const accounts = await listAdminPartnerAccounts();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">{tKeys("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>
      <ApiKeysTabs active="accounts" />
      <PartnerAccountsPanel accounts={accounts} canManage={hasAccess(access, PERMISSIONS.apiKeysManage)} />
    </div>
  );
}
