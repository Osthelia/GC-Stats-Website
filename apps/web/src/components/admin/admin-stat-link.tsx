/**
 * GC-Stats - admin-stat-link
 *
 * Metric card that filters a list: the active one is highlighted.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { ComponentProps } from "react";
import { Link } from "@/i18n/navigation";
import { StatCard } from "@osthelia/dashboard-ui/components/card";
import { cn } from "@/lib/utils";

export function AdminStatLink({ href, active, ...card }: { href: ComponentProps<typeof Link>["href"]; active: boolean } & ComponentProps<typeof StatCard>) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "block rounded-2xl transition-all outline-none hover:-translate-y-0.5 hover:shadow-soft-lg focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-0 active:scale-[0.99]",
        active && "ring-2 ring-primary",
      )}
    >
      <StatCard {...card} />
    </Link>
  );
}
