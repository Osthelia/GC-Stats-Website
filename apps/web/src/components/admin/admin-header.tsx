/**
 * GC-Stats - admin-header
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { SidebarTrigger } from "@osthelia/dashboard-ui/components/sidebar";
import { AdminUserMenu } from "@/components/admin/admin-user-menu";
import { AdminSettingsMenu } from "@/components/admin/admin-settings-menu";
import { usePathname } from "@/i18n/navigation";
import { matchAdminNavItem } from "@/lib/admin-nav-items";

export function AdminHeader({ isDashboard }: { isDashboard: boolean }) {
  const t = useTranslations("admin.nav");
  const pathname = usePathname();
  const current = matchAdminNavItem(pathname);

  return (
    <header data-slot="dashboard-header" className="sticky top-0 z-10 flex h-16 flex-none items-center gap-2 bg-background/80 px-4 backdrop-blur md:px-6">
      <SidebarTrigger />
      <div className="w-1/3 min-w-0 truncate ml-2">
        <span className="text-sm font-medium">{current ? t(current.labelKey) : t("dashboard")}</span>
      </div>
      <div className="ml-auto flex items-center gap-3">
        <AdminSettingsMenu />
        <AdminUserMenu isAdmin isDashboard={isDashboard} />
      </div>
    </header>
  );
}
