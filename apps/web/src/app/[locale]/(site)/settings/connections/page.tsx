/**
 * GC-Stats — page
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { AppLocale } from "@/i18n/routing";
import { redirect } from "@/i18n/navigation";
import { getCurrentUserId } from "@/lib/session";
import { listUserOAuthConsents } from "@/lib/oauth-consents";
import { SettingsShell } from "@/components/settings/settings-shell";
import { ConnectedAppsSettings } from "@/components/settings/connected-apps-settings";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as AppLocale, namespace: "accountSettings.connectedApps" });
  return { title: t("heading") };
}

export default async function ConnectionsSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale as AppLocale);

  const userId = await getCurrentUserId();
  if (!userId) {
    redirect({ href: "/login", locale: locale as AppLocale });
    return null;
  }

  const apps = await listUserOAuthConsents(userId);
  const t = await getTranslations({ locale: locale as AppLocale, namespace: "accountSettings" });

  return (
    <SettingsShell active="connections" title={t("connectionsTitle")} subtitle={t("connectionsSubtitle")}>
      <ConnectedAppsSettings apps={apps} />
    </SettingsShell>
  );
}
