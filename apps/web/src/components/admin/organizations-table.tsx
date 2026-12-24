/**
 * GC-Stats - organizations-table
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminEntityLogo } from "@/components/admin/admin-entity-logo";
import { AdminSortHead } from "@/components/admin/admin-sort-head";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import type { AdminListFilterDef } from "@/components/admin/admin-list-toolbar";
import { CountryFlag } from "@/components/admin/country-flag";
import { countryNames } from "@/lib/countries";
import { organizationTagStyle } from "@/lib/organization-tags";
import { cn } from "@/lib/utils";
import type { AdminOrganizationRow } from "@/lib/admin-organizations";
import type { SortDirection } from "@/lib/admin-users";
import type { AppLocale } from "@/i18n/routing";

export type OrganizationsTableRow = AdminOrganizationRow & { logoUrl: string | null };

/** Table of the organizations list: search and filters in the card header, sortable columns, pager in the footer. */
export function OrganizationsTable({
  organizations,
  sortable,
  pagination,
  search,
  actions,
}: {
  organizations: OrganizationsTableRow[];
  sortable: { pathname: string; sort: string; direction: SortDirection; query: Record<string, string> };
  pagination: { page: number; totalPages: number; total: number };
  search: { placeholder: string; value: string; filters?: AdminListFilterDef[] };
  /** Buttons on the right of the card header (create...). */
  actions?: React.ReactNode;
}) {
  const t = useTranslations("admin.organizations");
  const tTags = useTranslations("admin.organizations.tagOptions");
  const locale = useLocale() as AppLocale;

  const head = (col: string, label: string) => (
    <AdminSortHead
      pathname={sortable.pathname}
      col={col}
      label={label}
      currentSort={sortable.sort}
      currentDirection={sortable.direction}
      query={sortable.query}
    />
  );

  return (
    <AdminTableCard
      search={{
        searchPlaceholder: search.placeholder,
        searchValue: search.value,
        filters: search.filters,
        query: { sort: sortable.sort, direction: sortable.direction },
      }}
      actions={actions}
      pager={{ pathname: sortable.pathname, ...pagination, query: sortable.query }}
    >
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            {head("name", t("columnName"))}
            <TableHead>{t("columnCountry")}</TableHead>
            <TableHead>{t("columnTags")}</TableHead>
            {head("members", t("columnMembers"))}
            <TableHead className="text-right" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {organizations.length === 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                {t("noResults")}
              </TableCell>
            </TableRow>
          )}
          {organizations.map((organization) => (
            <TableRow key={organization.id}>
              <TableCell>
                <Link href={`/admin/organizations/${organization.id}`} className="flex w-fit items-center gap-2.5 hover:underline">
                  <AdminEntityLogo src={organization.logoUrl} alt="" sizeClassName="size-8" />
                  <span className="font-medium">{organization.name}</span>
                  <span className="text-xs text-muted-foreground">{organization.slug}</span>
                </Link>
              </TableCell>
              <TableCell className="text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <CountryFlag code={organization.countryCode} secondaryCode={organization.secondaryCountryCode} className="size-3.5 shrink-0" />
                  {countryNames(organization.countryCode, organization.secondaryCountryCode, locale) ?? "-"}
                </span>
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1">
                  {organization.tags.length === 0 && <span className="text-muted-foreground">-</span>}
                  {organization.tags.map((tag) => (
                    <Badge key={tag} variant="outline" className={cn(organizationTagStyle(tag))}>
                      {tTags.has(tag) ? tTags(tag) : tag}
                    </Badge>
                  ))}
                </div>
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">{t("membersCount", { count: organization.memberCount })}</TableCell>
              <TableCell className="text-right">
                <Button variant="outline" size="sm" asChild>
                  <Link href={`/admin/organizations/${organization.id}`}>{t("manage")}</Link>
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </AdminTableCard>
  );
}
