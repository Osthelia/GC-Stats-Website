/**
 * GC-Stats - settings-nav
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getTranslations } from "next-intl/server";
import { Bell, Database, FilePen, Gavel, KeyRound, Link2, ShieldCheck, UserRound, type LucideIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { getExplorerAccess } from "@/lib/data-explorer/access";
import { listKeys } from "@/lib/data-explorer/keys";
import { getCurrentUserId } from "@/lib/session";
import { cn } from "@/lib/utils";

const TABS = ["profile", "account", "connections", "api", "data-explorer", "notifications", "sanctions", "change-requests"] as const;

export type SettingsTab = (typeof TABS)[number];

export async function SettingsNav({ active }: { active: SettingsTab }) {
  const t = await getTranslations("accountSettings");
  const tExplorer = await getTranslations("dataExplorer");
  // Early access: the tab only shows to those who have it, or who still have a key stored there to remove.
  const showExplorer = async () => {
    if ((await getExplorerAccess()).ok) return true;
    const userId = await getCurrentUserId();
    return userId !== null && (await listKeys({ userId })).length > 0;
  };
  const tabs = active === "data-explorer" || (await showExplorer()) ? TABS : TABS.filter((tab) => tab !== "data-explorer");
  const hrefs: Record<(typeof TABS)[number], string> = {
    profile: "/settings/profile",
    account: "/settings/account",
    connections: "/settings/connections",
    api: "/settings/api",
    "data-explorer": "/settings/data-explorer",
    notifications: "/settings/notifications",
    sanctions: "/settings/sanctions",
    "change-requests": "/settings/change-requests",
  };
  const labels: Record<(typeof TABS)[number], string> = {
    profile: t("profile.navLabel"),
    account: t("navLabel"),
    connections: t("connectionsNavLabel"),
    api: t("publicApi.navLabel"),
    "data-explorer": tExplorer("title"),
    notifications: t("notificationsNavLabel"),
    sanctions: t("sanctions.navLabel"),
    "change-requests": t("changeRequestsNavLabel"),
  };

  const icons: Record<(typeof TABS)[number], LucideIcon> = {
    profile: UserRound,
    account: ShieldCheck,
    connections: Link2,
    api: KeyRound,
    "data-explorer": Database,
    notifications: Bell,
    sanctions: Gavel,
    "change-requests": FilePen,
  };

  // A side column on wide screens, a scrolling row below that.
  return (
    <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 lg:sticky lg:top-[90px] lg:flex-col lg:overflow-visible">
      {tabs.map((tab) => {
        const on = tab === active;
        const Icon = icons[tab];
        return (
          <Link
            key={tab}
            href={hrefs[tab]}
            aria-current={on ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-2.5 rounded-[10px] border px-3 py-2.5 text-[14px] font-semibold whitespace-nowrap transition-all active:scale-[0.98]",
              on
                ? "border-neutral-800 bg-[var(--gcs-surface-2)] text-[var(--gcs-text)]"
                : "border-transparent text-[var(--gcs-text-secondary)] hover:bg-[var(--gcs-hover)] hover:text-[var(--gcs-text)]",
            )}
          >
            <Icon className={cn("size-4 flex-none", on && "text-[#e4ae22]")} />
            {labels[tab]}
          </Link>
        );
      })}
    </nav>
  );
}
