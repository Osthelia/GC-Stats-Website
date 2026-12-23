/**
 * GC-Stats - dashboard-widget
 *
 * Card shared by the dashboard widgets: header, list of rows, empty state and pagination.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { ChevronLeft, ChevronRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@osthelia/dashboard-ui/components/card";
import { cn } from "@/lib/utils";

export type DashboardWidgetPagination = {
  pathname: string;
  pageParam: string;
  page: number;
  totalPages: number;
  total: number;
  /** Query kept on the page links, the page param excluded. */
  query: Record<string, string>;
};

async function WidgetPagination({ pathname, pageParam, page, totalPages, total, query }: DashboardWidgetPagination) {
  const t = await getTranslations("admin.dashboard");
  const href = (target: number) => ({ pathname, query: { ...query, [pageParam]: String(target) } });

  return (
    <div className="flex items-center justify-between gap-3 border-t px-4 pt-3">
      <span className="text-xs text-muted-foreground tabular-nums">{total}</span>
      <div className="flex items-center gap-2">
        {page <= 1 ? (
          <Button variant="outline" size="icon-sm" disabled aria-label={t("previousPage")}>
            <ChevronLeft />
          </Button>
        ) : (
          <Button variant="outline" size="icon-sm" asChild>
            <Link href={href(page - 1)} aria-label={t("previousPage")}>
              <ChevronLeft />
            </Link>
          </Button>
        )}
        <span className="text-xs text-muted-foreground tabular-nums">
          {page} / {totalPages}
        </span>
        {page >= totalPages ? (
          <Button variant="outline" size="icon-sm" disabled aria-label={t("nextPage")}>
            <ChevronRight />
          </Button>
        ) : (
          <Button variant="outline" size="icon-sm" asChild>
            <Link href={href(page + 1)} aria-label={t("nextPage")}>
              <ChevronRight />
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}

/** `header` replaces the plain title when the widget has its own controls (tabs). */
export async function DashboardWidget({
  title,
  header,
  empty,
  isEmpty,
  pagination,
  children,
}: {
  title?: string;
  header?: React.ReactNode;
  empty: string;
  isEmpty: boolean;
  pagination: DashboardWidgetPagination;
  children: React.ReactNode;
}) {
  return (
    <Card className="gap-0 py-4">
      <CardHeader className="pb-3">{header ?? <CardTitle className="text-sm">{title}</CardTitle>}</CardHeader>
      {isEmpty ? (
        <CardContent className="py-8 text-center text-sm text-muted-foreground">{empty}</CardContent>
      ) : (
        <CardContent className="flex flex-col gap-0.5 px-2">{children}</CardContent>
      )}
      {pagination.totalPages > 1 && <WidgetPagination {...pagination} />}
    </Card>
  );
}

const ROW_CLASS = "flex flex-col gap-1.5 rounded-xl px-2.5 py-2";

/** A row of a widget, a link when it has a target. */
export function DashboardWidgetRow({
  href,
  className,
  children,
}: {
  href?: React.ComponentProps<typeof Link>["href"] | null;
  className?: string;
  children: React.ReactNode;
}) {
  if (!href) return <div className={cn(ROW_CLASS, className)}>{children}</div>;
  return (
    <Link
      href={href}
      className={cn(
        ROW_CLASS,
        "transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-px",
        className,
      )}
    >
      {children}
    </Link>
  );
}
