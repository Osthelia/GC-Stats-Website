/**
 * GC-Stats - news-list-table
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon, ExternalLinkIcon, PlusIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Card } from "@osthelia/dashboard-ui/components/card";
import { DateInput } from "@osthelia/dashboard-ui/components/date-input";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { PageHeader } from "@osthelia/dashboard-ui/components/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { NewsStatusBadge } from "@/components/dashboard/news/news-status-badge";
import { cn } from "@/lib/utils";
import { FormattedDate } from "@/components/formatted-date";
import type { DashboardNewsListRow } from "@/lib/dashboard-news-data";

type SortKey = "title" | "status" | "lang" | "updatedAt";

const ALL = "__all__";
const STATUS_FILTERS = ["draft", "in_review", "changes_requested", "approved", "published", "scheduled", "archived"] as const;

// Simple accent-insensitive substring match: this table's data is already
// loaded client-side (one organization's articles, never a large volume),
// no need for the typo-tolerant DB search used by admin's paginated lists.
function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function matchesStatusFilter(article: DashboardNewsListRow, filter: string): boolean {
  if (filter === ALL) return true;
  if (filter === "scheduled") return article.isScheduled;
  if (filter === "published") return article.status === "published" && !article.isScheduled;
  return article.status === filter;
}

export function NewsListTable({
  articles,
  listHref,
  canCreate,
  canEdit = true,
  showAuthorProfileLink = false,
  publicHref,
  showHeader = true,
}: {
  articles: DashboardNewsListRow[];
  listHref: string;
  canCreate: boolean;
  /** false for a pure reviewer (organization.news.publish without .edit): the row opens the article read-only for review instead of editing, see NewsEditorForm's canEdit prop. */
  canEdit?: boolean;
  /** Org-scoped lists only: the byline profile lives outside this organization's own nav (see /dashboard/author/profile), so link out to it here rather than leaving it undiscoverable. */
  showAuthorProfileLink?: boolean;
  /** Public news listing this dashboard manages (organization or author profile), if the caller resolved one. */
  publicHref?: string;
  /** false when the page already has its own header (author profile). */
  showHeader?: boolean;
}) {
  const t = useTranslations("dashboard.news");
  const tStatus = useTranslations("dashboard.news.status");
  const [sort, setSort] = useState<SortKey>("updatedAt");
  const [direction, setDirection] = useState<"asc" | "desc">("desc");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(ALL);
  const [langFilter, setLangFilter] = useState(ALL);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  function toggleSort(key: SortKey) {
    if (sort === key) setDirection((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(key);
      setDirection("asc");
    }
  }

  const langOptions = useMemo(() => [...new Set(articles.map((a) => a.lang))].sort(), [articles]);
  const hasActiveFilters = search.trim() !== "" || statusFilter !== ALL || langFilter !== ALL || dateFrom !== "" || dateTo !== "";

  function clearFilters() {
    setSearch("");
    setStatusFilter(ALL);
    setLangFilter(ALL);
    setDateFrom("");
    setDateTo("");
  }

  const filtered = articles.filter((a) => {
    if (search.trim() && !normalize(a.title).includes(normalize(search.trim()))) return false;
    if (!matchesStatusFilter(a, statusFilter)) return false;
    if (langFilter !== ALL && a.lang !== langFilter) return false;
    if (dateFrom && a.updatedAt.toISOString().slice(0, 10) < dateFrom) return false;
    if (dateTo && a.updatedAt.toISOString().slice(0, 10) > dateTo) return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    let cmp: number;
    if (sort === "title") cmp = a.title.localeCompare(b.title);
    else if (sort === "status") cmp = a.status.localeCompare(b.status);
    else if (sort === "lang") cmp = a.lang.localeCompare(b.lang);
    else cmp = a.updatedAt.getTime() - b.updatedAt.getTime();
    return direction === "asc" ? cmp : -cmp;
  });

  function Th({ label, sortKey }: { label: string; sortKey: SortKey }) {
    const active = sort === sortKey;
    const Icon = !active ? ArrowUpDownIcon : direction === "asc" ? ArrowUpIcon : ArrowDownIcon;
    return (
      <TableHead aria-sort={active ? (direction === "asc" ? "ascending" : "descending") : undefined}>
        <button
          type="button"
          onClick={() => toggleSort(sortKey)}
          className={cn(
            "-mx-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-semibold tracking-wide uppercase transition-colors outline-none select-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-px",
            active && "text-foreground",
          )}
        >
          {label}
          <Icon className={cn("size-3.5", !active && "text-muted-foreground")} aria-hidden="true" />
        </button>
      </TableHead>
    );
  }

  const actions = (
    <>
      {publicHref && (
        <Button variant="outline" asChild>
          <Link href={publicHref} target="_blank" rel="noopener noreferrer">
            <ExternalLinkIcon />
            {t("publicPageButton")}
          </Link>
        </Button>
      )}
      {showAuthorProfileLink && (
        <Button variant="outline" asChild>
          <Link href="/dashboard/author/profile">{t("authorProfileLink")}</Link>
        </Button>
      )}
      {canCreate && (
        <Button asChild>
          <Link href={`${listHref}/new`}>
            <PlusIcon />
            {t("createButton")}
          </Link>
        </Button>
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      {showHeader ? (
        <PageHeader variant="plain" title={t("title")} actions={actions} />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{t("title")}</h2>
          <div className="flex flex-wrap gap-2">{actions}</div>
        </div>
      )}

      <Card className="gap-0 overflow-hidden py-0">
        <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
            className="w-full sm:w-56"
          />
          <AdminSelectField
            aria-label={t("columnStatus")}
            searchable={false}
            className="w-full sm:w-48"
            value={statusFilter}
            options={[{ value: ALL, label: t("filterStatusAll") }, ...STATUS_FILTERS.map((s) => ({ value: s, label: tStatus(s) }))]}
            onValueChange={setStatusFilter}
          />
          <AdminSelectField
            aria-label={t("columnLang")}
            searchable={false}
            className="w-full sm:w-40"
            value={langFilter}
            options={[{ value: ALL, label: t("filterLangAll") }, ...langOptions.map((l) => ({ value: l, label: l.toUpperCase() }))]}
            onValueChange={setLangFilter}
          />
          <DateInput value={dateFrom} onChange={setDateFrom} aria-label={t("filterDateFrom")} className="w-full sm:w-auto" />
          <DateInput value={dateTo} onChange={setDateTo} aria-label={t("filterDateTo")} className="w-full sm:w-auto" />
          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              {t("filterClear")}
            </Button>
          )}
        </div>

        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <Th label={t("columnTitle")} sortKey="title" />
              <Th label={t("columnStatus")} sortKey="status" />
              <Th label={t("columnLang")} sortKey="lang" />
              <Th label={t("columnUpdated")} sortKey="updatedAt" />
              <TableHead className="text-right" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  {articles.length === 0 ? t("empty") : t("noResults")}
                </TableCell>
              </TableRow>
            )}
            {sorted.map((article) => (
              <TableRow key={article.id}>
                <TableCell className="font-medium">{article.title}</TableCell>
                <TableCell>
                  <NewsStatusBadge status={article.status} isScheduled={article.isScheduled} />
                </TableCell>
                <TableCell className="font-mono text-xs uppercase">{article.lang}</TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  <FormattedDate date={article.updatedAt} mode="date" />
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-2">
                    <Button variant="ghost" size="icon-sm" asChild>
                      <Link
                        href={`/news/${article.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={t("viewPublicButton")}
                        title={t("viewPublicButton")}
                      >
                        <ExternalLinkIcon />
                      </Link>
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`${listHref}/${article.id}`}>{canEdit ? t("editButton") : t("reviewButton")}</Link>
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
