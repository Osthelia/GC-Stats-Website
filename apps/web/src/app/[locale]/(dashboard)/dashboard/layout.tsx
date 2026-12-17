/**
 * GC-Stats — layout
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { requireDashboardAccess } from "@/lib/dashboard-rbac";
import { ADMIN_ACCESS_PERMISSION, getGlobalAccess, hasAccess } from "@/lib/rbac";
import { getCurrentLogoUrlsThemed } from "@/lib/admin-logos";
import type { AppLocale } from "@/i18n/routing";
import { SidebarProvider, SidebarInset } from "@osthelia/dashboard-ui/components/sidebar";
import { ThemeProvider } from "@osthelia/dashboard-ui/components/theme-provider";
import { themeInitScript } from "@osthelia/dashboard-ui/lib/theme";
import { densityInitScript } from "@osthelia/dashboard-ui/lib/density";
import { UiLabelsProvider } from "@osthelia/dashboard-ui/components/ui-labels-provider";
import { uiLabels } from "@osthelia/dashboard-ui/lib/labels";
import { AdminSettingsProvider } from "@/components/admin/admin-settings-provider";
import { DashboardSidebar } from "@/components/dashboard/dashboard-sidebar";
import { DashboardHeader } from "@/components/dashboard/dashboard-header";
import { publicGames } from "@/lib/public-games";
import { DashboardRefreshOnFocus } from "@/components/dashboard/dashboard-refresh-on-focus";

// Overrides the root layout's "%s | GC-Stats" template for everything under
// /dashboard, same pattern as (admin)/admin/layout.tsx, and the same dashboard-ui shell.
export const metadata: Metadata = {
  title: { template: "%s | GC Stats", default: "Dashboard | GC Stats" },
};

export default async function DashboardLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const access = await requireDashboardAccess(locale as AppLocale);

  const isAdmin = hasAccess(await getGlobalAccess(access.userId), ADMIN_ACCESS_PERMISSION);

  const logoUrls = await getCurrentLogoUrlsThemed(
    "organization",
    access.memberships.map((m) => m.organizationId),
  );

  // Sets aren't RSC-serializable across the server/client boundary, so
  // DashboardSidebar (a client component) gets plain arrays instead.
  const organizations = access.memberships.map((m) => ({
    organizationId: m.organizationId,
    organizationName: m.organizationName,
    roleName: m.roleName,
    isOwner: m.isOwner,
    permissions: [...m.permissions],
    isGlobalAdminOverride: m.isGlobalAdminOverride ?? false,
    isTeamLinked: m.isTeamLinked,
    hasDataExplorer: m.hasDataExplorer,
    logoUrl: logoUrls.get(m.organizationId)?.light ?? null,
    darkLogoUrl: logoUrls.get(m.organizationId)?.dark ?? null,
  }));

  const switcherOrganizations = access.memberships.map((m) => ({
    organizationId: m.organizationId,
    organizationName: m.organizationName,
    logoUrl: logoUrls.get(m.organizationId)?.light ?? null,
    darkLogoUrl: logoUrls.get(m.organizationId)?.dark ?? null,
    isGlobalAdminOverride: m.isGlobalAdminOverride ?? false,
  }));

  return (
    <NextIntlClientProvider>
      <UiLabelsProvider labels={uiLabels[locale as AppLocale]}>
        <ThemeProvider>
          <AdminSettingsProvider>
            <script dangerouslySetInnerHTML={{ __html: themeInitScript + densityInitScript }} />
            <div className="dui-root min-h-svh bg-background text-foreground">
              <SidebarProvider>
                <DashboardRefreshOnFocus />
                <DashboardSidebar organizations={organizations} isAuthorAdmin={access.isAuthorAdmin} />
                <SidebarInset className="bg-transparent">
                  <DashboardHeader
                    organizations={switcherOrganizations}
                    isAuthor={access.isAuthor}
                    hasApiKey={access.hasApiKey}
                    hasDiscord={access.hasDiscord}
                    hasTwitch={access.hasTwitch}
                    isAuthorAdmin={access.isAuthorAdmin}
                    isAdmin={isAdmin}
                    games={publicGames()}
                  />
                  <div className="flex flex-1 flex-col gap-6 p-4 pt-2 md:p-6 md:pt-2">{children}</div>
                </SidebarInset>
              </SidebarProvider>
            </div>
          </AdminSettingsProvider>
        </ThemeProvider>
      </UiLabelsProvider>
    </NextIntlClientProvider>
  );
}
