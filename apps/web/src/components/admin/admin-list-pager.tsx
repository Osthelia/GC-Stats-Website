/**
 * GC-Stats - admin-list-pager
 *
 * Previous and next links of a server paginated list.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";

export function AdminListPager({
  pathname,
  page,
  totalPages,
  total,
  query,
  pageParam = "page",
  hash,
}: {
  pathname: string;
  page: number;
  totalPages: number;
  total: number;
  query: Record<string, string>;
  /** Query parameter holding the page, for a page with several pagers. */
  pageParam?: string;
  /** Id of the element to scroll to after changing page, instead of the top of the page. */
  hash?: string;
}) {
  const t = useTranslations("admin.dashboard");
  if (totalPages <= 1) return null;
  const clean = Object.fromEntries(Object.entries(query).filter(([k, v]) => v !== "" && k !== pageParam));
  const href = (target: number) => ({ pathname, query: { ...clean, [pageParam]: String(target) }, hash });

  return (
    <div className="flex items-center justify-between gap-3 border-t px-4 py-3">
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
