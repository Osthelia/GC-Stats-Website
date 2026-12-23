/**
 * GC-Stats - public-api-keys-table
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import type { AdminListFilterDef } from "@/components/admin/admin-list-toolbar";
import { PublicApiKeyActions } from "@/components/admin/public-api-key-actions";
import { PublicApiKeyStatusBadges } from "@/components/admin/public-api-key-status-badges";
import { FormattedDate } from "@/components/formatted-date";
import type { AdminPublicApiKeyRow } from "@/lib/admin-public-api-keys";

export function PublicApiKeysTable({
  keys,
  canManage,
  search,
  pager,
}: {
  keys: AdminPublicApiKeyRow[];
  canManage: boolean;
  search: { placeholder: string; value: string; filters: AdminListFilterDef[] };
  pager: { pathname: string; page: number; totalPages: number; total: number; query: Record<string, string> };
}) {
  const t = useTranslations("admin.publicApiKeys");
  const tKeys = useTranslations("admin.apiKeys");

  return (
    <AdminTableCard search={{ searchPlaceholder: search.placeholder, searchValue: search.value, filters: search.filters, query: {} }} pager={pager}>
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            <TableHead>{tKeys("columnClientName")}</TableHead>
            <TableHead>{tKeys("columnUser")}</TableHead>
            <TableHead>{tKeys("columnKey")}</TableHead>
            <TableHead>{t("columnCreated")}</TableHead>
            <TableHead>{tKeys("columnRequests")}</TableHead>
            <TableHead>{tKeys("columnStatus")}</TableHead>
            <TableHead className="text-right" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {keys.length === 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                {t("empty")}
              </TableCell>
            </TableRow>
          )}
          {keys.map((key) => (
            <TableRow key={key.id}>
              <TableCell className="max-w-xs">
                <Link href={`/admin/api-keys/${key.id}`} className="font-medium hover:underline">
                  {key.clientName}
                </Link>
                {key.usageDescription && <p className="line-clamp-2 text-xs whitespace-normal text-muted-foreground">{key.usageDescription}</p>}
              </TableCell>
              <TableCell>
                {key.userId ? (
                  <Link href={`/admin/users/${key.userId}`} className="font-medium hover:underline">
                    {key.username ?? key.email ?? key.userId}
                  </Link>
                ) : (
                  "-"
                )}
              </TableCell>
              <TableCell className="font-mono text-xs text-muted-foreground">{key.keyHashPreview}…</TableCell>
              <TableCell className="text-muted-foreground">
                <FormattedDate date={key.createdAt} mode="date" />
              </TableCell>
              <TableCell className="text-muted-foreground">{t("requests30d", { count: key.requests30d })}</TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1">
                  <PublicApiKeyStatusBadges apiKey={key} />
                </div>
              </TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end">
                  <PublicApiKeyActions apiKey={key} canManage={canManage} />
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </AdminTableCard>
  );
}
