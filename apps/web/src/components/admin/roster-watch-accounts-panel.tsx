/**
 * GC-Stats - roster-watch-accounts-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Switch } from "@osthelia/dashboard-ui/components/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import { RosterWatchAccountDialog } from "@/components/admin/roster-watch-account-dialog";
import { RosterWatchImportDialog } from "@/components/admin/roster-watch-import-dialog";
import { setMonitoredAccountEnabled } from "@/actions/admin-roster-watch";
import type { MonitoredAccountRow } from "@/lib/admin-roster-watch";

const ACCOUNTS_PAGE_SIZE = 10;

/** Followed X accounts: local search and pager (the list is small and fully loaded), add and import in the card header. */
export function RosterWatchAccountsPanel({ accounts, canManage }: { accounts: MonitoredAccountRow[]; canManage: boolean }) {
  const t = useTranslations("admin.rosterWatch.accounts");
  const format = useFormatter();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const needle = search.trim().toLowerCase();
  const filtered = needle
    ? accounts.filter((account) => account.teamName.toLowerCase().includes(needle) || account.xHandle.toLowerCase().includes(needle))
    : accounts;
  const totalPages = Math.max(1, Math.ceil(filtered.length / ACCOUNTS_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visible = filtered.slice((currentPage - 1) * ACCOUNTS_PAGE_SIZE, currentPage * ACCOUNTS_PAGE_SIZE);

  function handleToggle(account: MonitoredAccountRow, enabled: boolean) {
    startTransition(async () => {
      const result = await setMonitoredAccountEnabled(account.id, enabled);
      if (!result.ok) {
        toast.error(t(`error.${result.error}`));
        return;
      }
      toast.success(t(enabled ? "toastEnabled" : "toastDisabled"));
      router.refresh();
    });
  }

  return (
    <AdminTableCard>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            maxLength={100}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
            className="pl-8"
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        {canManage && (
          <div className="ml-auto flex items-center gap-2">
            <RosterWatchImportDialog />
            <RosterWatchAccountDialog />
          </div>
        )}
      </div>
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            <TableHead>{t("team")}</TableHead>
            <TableHead>{t("handle")}</TableHead>
            <TableHead>{t("lastPolled")}</TableHead>
            <TableHead>{t("lastError")}</TableHead>
            <TableHead className="text-right">{t("enabled")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtered.length === 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                {accounts.length === 0 ? t("empty") : t("noResults")}
              </TableCell>
            </TableRow>
          )}
          {visible.map((account) => (
            <TableRow key={account.id}>
              <TableCell className="font-medium">{account.teamName}</TableCell>
              <TableCell>
                <a
                  href={`https://x.com/${account.xHandle}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline-offset-4 hover:underline focus-visible:underline active:opacity-70"
                >
                  @{account.xHandle}
                </a>
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {account.lastPolledAt ? format.dateTime(new Date(account.lastPolledAt), { dateStyle: "medium", timeStyle: "short" }) : "-"}
              </TableCell>
              <TableCell className="max-w-72 truncate text-sm text-destructive" title={account.lastError ?? undefined}>
                {account.lastError ?? "-"}
              </TableCell>
              <TableCell className="text-right">
                <Switch
                  checked={account.enabled}
                  disabled={!canManage || isPending}
                  aria-label={t("enabled")}
                  onCheckedChange={(checked) => handleToggle(account, checked)}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-3 border-t px-4 py-3">
          <span className="text-xs text-muted-foreground tabular-nums">{t("count", { count: filtered.length })}</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" aria-label={t("previous")} disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>
              <ChevronLeft />
            </Button>
            <span className="text-xs text-muted-foreground tabular-nums">
              {currentPage} / {totalPages}
            </span>
            <Button variant="outline" size="sm" aria-label={t("next")} disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>
              <ChevronRight />
            </Button>
          </div>
        </div>
      )}
    </AdminTableCard>
  );
}
