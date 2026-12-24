/**
 * GC-Stats - page
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PERMISSIONS } from "@gc-stats/db";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import { CoverageLinksPanel } from "@/components/admin/coverage-links-panel";
import { CoverageSitesPanel } from "@/components/admin/coverage-sites-panel";
import type { AppLocale } from "@/i18n/routing";
import { gameFromParams } from "@/lib/game";
import { openCoverageConfig } from "@/lib/open-coverage/config";
import { listSitesAndLinks } from "@/lib/open-coverage/review";
import { hasAccess, requireAdminPermission } from "@/lib/rbac";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.coverage" });
  return { title: t("title") };
}

export default async function AdminCoveragePage({ params }: { params: Promise<{ locale: string; game: string }> }) {
  const game = await gameFromParams(params);
  // Open Coverage 1 covers Valorant only
  if (game !== "valorant") notFound();
  const { locale } = await params;
  const access = await requireAdminPermission(locale as AppLocale, PERMISSIONS.coverageView, game);
  const t = await getTranslations({ locale, namespace: "admin.coverage" });
  const canManage = hasAccess(access, PERMISSIONS.coverageManage);
  const config = openCoverageConfig();
  const { sites, links } = await listSitesAndLinks();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
          {config && <AdminInfoHint>{t("originHint", { origin: config.origin })}</AdminInfoHint>}
        </div>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>
      {!config && (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {t("error.notConfigured")}
        </p>
      )}
      <CoverageLinksPanel
        links={links}
        sites={sites.filter((s) => s.enabled).map((s) => ({ id: s.id, name: s.name }))}
        canManage={canManage && config !== null}
      />
      <CoverageSitesPanel sites={sites} canManage={canManage} />
    </div>
  );
}
