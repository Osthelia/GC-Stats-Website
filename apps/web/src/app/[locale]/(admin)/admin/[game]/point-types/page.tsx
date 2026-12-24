/**
 * GC-Stats — page
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PERMISSIONS } from "@gc-stats/db";
import { PointTypesPanel } from "@/components/admin/point-types-panel";
import { listAdminPointTypes } from "@/lib/admin-point-types";
import { requireAdminPermission, hasAccess } from "@/lib/rbac";
import { currentLogo, getEntityLogosBatch } from "@/lib/admin-logos";
import type { AppLocale } from "@/i18n/routing";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.pointTypes" });
  return { title: t("title") };
}

export default async function AdminPointTypesPage({ params }: { params: Promise<{ locale: string; game: string }> }) {
  const game = await gameFromParams(params);
  const { locale } = await params;
  const access = await requireAdminPermission(locale as AppLocale, PERMISSIONS.pointTypesView, game);
  const t = await getTranslations({ locale, namespace: "admin.pointTypes" });

  const pointTypes = await listAdminPointTypes(game);
  const logoMap = await getEntityLogosBatch(
    "point-type",
    pointTypes.map((p) => p.id),
    game,
  );
  const logos = Object.fromEntries(logoMap);
  const logoUrls = Object.fromEntries(pointTypes.map((p) => [p.id, currentLogo(logoMap.get(p.id) ?? [])?.thumbnailUrl ?? null]));
  const canManage = hasAccess(access, PERMISSIONS.pointTypesManage);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>

      <PointTypesPanel pointTypes={pointTypes} logos={logos} logoUrls={logoUrls} canManage={canManage} />
    </div>
  );
}
