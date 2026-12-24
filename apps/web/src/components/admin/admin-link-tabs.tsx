/**
 * GC-Stats - admin-link-tabs
 *
 * Row of links styled like the package Segmented, for choices kept in the URL (tab, game).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export type AdminLinkTab = {
  key: string;
  href: React.ComponentProps<typeof Link>["href"];
  label: string;
  active: boolean;
  icon?: React.ReactNode;
  /** Classes of the active tab, to give an entry its own color. */
  activeClassName?: string;
  /** Small marker on the tab (a game that is not public yet), with its accessible text. */
  marker?: string;
  title?: string;
};

/** Classes of one tab of a row of tabs, shared by the link tabs and the tabs that run an action. */
export function adminTabClassName(active: boolean, activeClassName?: string): string {
  return cn(
    "relative inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
    active ? cn("bg-card text-foreground shadow-xs", activeClassName) : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
  );
}

export function AdminLinkTabs({ label, tabs, className }: { label: string; tabs: AdminLinkTab[]; className?: string }) {
  return (
    <nav aria-label={label} className={cn("grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-muted p-1", className)}>
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          title={tab.title}
          aria-current={tab.active ? "page" : undefined}
          className={adminTabClassName(tab.active, tab.activeClassName)}
        >
          {tab.icon}
          {tab.label}
          {tab.marker && <span role="img" aria-label={tab.marker} className="absolute top-1 right-1 size-1.5 rounded-full bg-warning" />}
        </Link>
      ))}
    </nav>
  );
}
