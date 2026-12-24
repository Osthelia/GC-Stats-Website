/**
 * GC-Stats — page
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ORGANIZATION_PERMISSIONS } from "@gc-stats/db";
import { requireDashboardOrgAccess, hasOrgPermission } from "@/lib/dashboard-rbac";
import { getAdminOrganization } from "@/lib/admin-organizations";
import { listOrganizationVodRows } from "@/lib/dashboard-vods-data";
import { listSiteLanguages } from "@/lib/news-languages";
import { parseEntityId } from "@/lib/entity-id";
import type { AppLocale } from "@/i18n/routing";
import { OrgVodsPanel } from "@/components/dashboard/org-vods-panel";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "dashboard.vods" });
  return { title: t("title") };
}

export default async function DashboardOrganizationVodsPage({ params }: { params: Promise<{ locale: string; organizationId: string; game: string }> }) {
  const game = await gameFromParams(params);
  const { locale, organizationId } = await params;
  const id = parseEntityId(organizationId);
  if (id === null) notFound();

  const { membership } = await requireDashboardOrgAccess(locale as AppLocale, id);
  const [organization, vods, languages] = await Promise.all([getAdminOrganization(id), listOrganizationVodRows(game, id), listSiteLanguages()]);
  if (!organization) notFound();

  const t = await getTranslations({ locale, namespace: "dashboard.vods" });

  return (
    <OrgVodsPanel
      organizationId={id}
      title={t("title")}
      hint={t("subtitle")}
      vods={vods}
      languages={languages}
      canManage={hasOrgPermission(membership, ORGANIZATION_PERMISSIONS.vodsLink)}
    />
  );
}
