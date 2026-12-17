/**
 * GC-Stats - page
 *
 * Settings of the self service public API keys.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PERMISSIONS } from "@gc-stats/db";
import { ApiKeysTabs } from "@/components/admin/api-keys-tabs";
import { PublicApiSettingsForm } from "@/components/admin/public-api-settings-form";
import { readPublicApiConfig } from "@/lib/public-api/config";
import { hasAccess, requireAdminPermission } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.apiKeys" });
  return { title: t("title") };
}

export default async function AdminApiSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const access = await requireAdminPermission(locale as AppLocale, PERMISSIONS.settingsView);
  const t = await getTranslations({ locale, namespace: "admin.apiKeys" });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>

      <ApiKeysTabs active="settings" />

      <PublicApiSettingsForm initialConfig={await readPublicApiConfig()} canManage={hasAccess(access, PERMISSIONS.settingsManage)} />
    </div>
  );
}
