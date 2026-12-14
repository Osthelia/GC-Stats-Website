/**
 * GC-Stats - admin-sort-head
 *
 * Column title of a server sorted list: the link re-requests the page with the new sort.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { TableHead } from "@osthelia/dashboard-ui/components/table";
import { cn } from "@/lib/utils";

export function AdminSortHead({
  pathname,
  col,
  label,
  currentSort,
  currentDirection,
  query,
}: {
  pathname: string;
  col: string;
  label: string;
  currentSort: string;
  currentDirection: "asc" | "desc";
  query: Record<string, string>;
}) {
  const active = currentSort === col;
  const Icon = !active ? ArrowUpDownIcon : currentDirection === "asc" ? ArrowUpIcon : ArrowDownIcon;
  const nextDirection = active && currentDirection === "asc" ? "desc" : "asc";
  const clean = Object.fromEntries(Object.entries(query).filter(([k, v]) => v !== "" && k !== "page"));

  return (
    <TableHead aria-sort={active ? (currentDirection === "asc" ? "ascending" : "descending") : undefined}>
      <Link
        href={{ pathname, query: { ...clean, sort: col, direction: nextDirection } }}
        className={cn(
          "-mx-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-semibold tracking-wide uppercase transition-colors outline-none select-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-px",
          active && "text-foreground",
        )}
      >
        {label}
        <Icon className={cn("size-3.5", !active && "text-muted-foreground")} aria-hidden="true" />
      </Link>
    </TableHead>
  );
}
