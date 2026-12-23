/**
 * GC-Stats - admin resources page
 *
 * Management of the public /{game}/resources page.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PERMISSIONS } from "@gc-stats/db";
import { ResourcesPanel } from "@/components/admin/resources-panel";
import { listResourceCategories } from "@/lib/resources-data";
import { requireAdminPermission, hasAccess } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.resources" });
  return { title: t("title") };
}

export default async function AdminResourcesPage({ params }: { params: Promise<{ locale: string; game: string }> }) {
  const game = await gameFromParams(params);
  const { locale } = await params;
  const access = await requireAdminPermission(locale as AppLocale, PERMISSIONS.resourcesView, game);
  const t = await getTranslations({ locale, namespace: "admin.resources" });
  const categories = await listResourceCategories(game);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>
      <ResourcesPanel categories={categories} canManage={hasAccess(access, PERMISSIONS.resourcesManage)} />
    </div>
  );
}
