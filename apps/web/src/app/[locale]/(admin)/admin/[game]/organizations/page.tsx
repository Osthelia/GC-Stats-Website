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
import { listAdminOrganizations, ORGANIZATIONS_PAGE_SIZE, type OrganizationSort, type OrganizationKind } from "@/lib/admin-organizations";
import { displayLogoUrl, getEntityLogosBatch } from "@/lib/admin-logos";
import { gameFromParams } from "@/lib/game";
import { requireAdminPermission, hasAccess } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";
import { CreateOrganizationDialog } from "@/components/admin/create-organization-dialog";
import { OrganizationsTable } from "@/components/admin/organizations-table";

const SORT_VALUES: OrganizationSort[] = ["name", "members"];
const KIND_VALUES: OrganizationKind[] = ["standalone", "team"];

type SearchParams = { q?: string; sort?: string; direction?: string; page?: string; status?: string };

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.organizations" });
  return { title: t("title") };
}

export default async function AdminOrganizationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; game: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const game = await gameFromParams(params);
  const sp = await searchParams;
  const access = await requireAdminPermission(locale as AppLocale, PERMISSIONS.organizationsView, game);
  const t = await getTranslations({ locale, namespace: "admin.organizations" });

  const q = (sp.q ?? "").trim();
  const sort = (SORT_VALUES as string[]).includes(sp.sort ?? "") ? (sp.sort as OrganizationSort) : "name";
  const direction = sp.direction === "desc" ? "desc" : "asc";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const kind = (KIND_VALUES as string[]).includes(sp.status ?? "") ? (sp.status as OrganizationKind) : "";

  const { rows, total } = await listAdminOrganizations({ game, q, sort, direction, page, kind: kind || undefined });
  const totalPages = Math.max(1, Math.ceil(total / ORGANIZATIONS_PAGE_SIZE));

  // Current logo of each listed organization: the ongoing visible one, theme agnostic first.
  const logos = await getEntityLogosBatch(
    "organization",
    rows.map((organization) => organization.id),
  );
  const organizations = rows.map((organization) => {
    const entries = logos.get(organization.id) ?? [];
    const current = entries.find((e) => e.isOngoing && e.isVisible && !e.theme) ?? entries.find((e) => e.isOngoing && e.isVisible) ?? null;
    return { ...organization, logoUrl: displayLogoUrl(current, "organization") };
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>

      <OrganizationsTable
        organizations={organizations}
        sortable={{ pathname: "/admin/organizations", sort, direction, query: { q, status: kind } }}
        pagination={{ page, totalPages, total }}
        actions={hasAccess(access, PERMISSIONS.organizationsEdit) ? <CreateOrganizationDialog /> : undefined}
        search={{
          placeholder: t("searchPlaceholder"),
          value: q,
          filters: [
            {
              key: "status",
              value: kind,
              label: t("filterKindLabel"),
              options: [
                { value: "", label: t("filterKindAll") },
                { value: "standalone", label: t("filterKindStandalone") },
                { value: "team", label: t("filterKindTeam") },
              ],
            },
          ],
        }}
      />
    </div>
  );
}
