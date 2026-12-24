/**
 * GC-Stats - org-activity-log-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { Fragment, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import { FormattedDate } from "@/components/formatted-date";
import { cn } from "@/lib/utils";
import type { OrgActivityLogRow } from "@/lib/organization-activity-log";

const EVENT_VARIANTS: Record<string, "success" | "info" | "destructive" | "secondary"> = {
  created: "success",
  updated: "info",
  deleted: "destructive",
};

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "-";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/** Activity log of an organization: search and filters in the card header, expandable rows, pager in the footer. */
export function OrgActivityLogPanel({
  rows,
  pagination,
  q,
  subject,
  event,
  subjects,
  events,
}: {
  rows: OrgActivityLogRow[];
  pagination: { page: number; totalPages: number; total: number; pathname: string; query: Record<string, string> };
  q: string;
  subject: string;
  event: string;
  subjects: string[];
  events: string[];
}) {
  const t = useTranslations("dashboard.logs");
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  function toggle(id: number) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const subjectLabel = (value: string) => (t.has(`subject.${value}`) ? t(`subject.${value}`) : value);
  const eventLabel = (value: string) => (t.has(`event.${value}`) ? t(`event.${value}`) : value);

  return (
    <AdminTableCard
      search={{
        searchPlaceholder: t("searchPlaceholder"),
        searchValue: q,
        query: {},
        filters: [
          {
            key: "subject",
            value: subject,
            label: t("subjectLabel"),
            options: [{ value: "", label: t("subjectAny") }, ...subjects.map((v) => ({ value: v, label: subjectLabel(v) }))],
          },
          {
            key: "event",
            value: event,
            label: t("eventLabel"),
            options: [{ value: "", label: t("eventAny") }, ...events.map((v) => ({ value: v, label: eventLabel(v) }))],
          },
        ],
      }}
      pager={pagination}
    >
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            <TableHead className="w-8" />
            <TableHead>{t("columnDescription")}</TableHead>
            <TableHead>{t("columnSubject")}</TableHead>
            <TableHead>{t("columnEvent")}</TableHead>
            <TableHead>{t("columnCauser")}</TableHead>
            <TableHead>{t("columnCreatedAt")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                {t("empty")}
              </TableCell>
            </TableRow>
          )}
          {rows.map((row) => {
            const changeEntries = row.changes ? Object.entries(row.changes) : [];
            const expandable = changeEntries.length > 0;
            const isOpen = expanded.has(row.id);
            return (
              <Fragment key={row.id}>
                <TableRow className={cn(expandable && "cursor-pointer")} onClick={() => expandable && toggle(row.id)}>
                  <TableCell>
                    {expandable &&
                      (isOpen ? <ChevronDown className="size-4 text-muted-foreground" /> : <ChevronRight className="size-4 text-muted-foreground" />)}
                  </TableCell>
                  <TableCell className="max-w-96">
                    <p className="truncate text-sm" title={row.description}>
                      {row.description}
                    </p>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {row.subjectType ? `${subjectLabel(row.subjectType)}${row.subjectId ? ` #${row.subjectId}` : ""}` : "-"}
                  </TableCell>
                  <TableCell>
                    {row.event ? (
                      <Badge variant={EVENT_VARIANTS[row.event] ?? "secondary"}>{eventLabel(row.event)}</Badge>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{row.actorUsername ?? t("systemCauser")}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    <FormattedDate date={row.createdAt} mode="datetime" />
                  </TableCell>
                </TableRow>
                {expandable && isOpen && (
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableCell />
                    <TableCell colSpan={5}>
                      <ul className="flex flex-col gap-1 py-1 text-xs">
                        {changeEntries.map(([field, change]) => (
                          <li key={field} className="break-all">
                            <span className="font-semibold">{field}</span>
                            <span className="text-muted-foreground">{": "}</span>
                            <span className="text-destructive">{formatValue(change.old)}</span>
                            <span className="text-muted-foreground">{" → "}</span>
                            <span className="text-success">{formatValue(change.new)}</span>
                          </li>
                        ))}
                      </ul>
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </AdminTableCard>
  );
}
