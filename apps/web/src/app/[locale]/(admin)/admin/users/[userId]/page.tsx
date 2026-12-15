/**
 * GC-Stats — page
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PERMISSIONS } from "@gc-stats/db";
import { Avatar, AvatarFallback, AvatarImage } from "@osthelia/dashboard-ui/components/avatar";
import { CalendarPlusIcon, ExternalLinkIcon, LogInIcon } from "lucide-react";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { PageHeader, PageHeaderMeta } from "@osthelia/dashboard-ui/components/page-header";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { RoleNameBadge } from "@/components/admin/role-name-badge";
import { ApiKeysPanel } from "@/components/admin/api-keys-panel";
import { GAMES } from "@gc-stats/db/game";
import { UserRolesPanel } from "@/components/admin/user-roles-panel";
import { UserAuthMethodsPanel } from "@/components/admin/user-auth-methods-panel";
import { UserAccessPanel } from "@/components/admin/user-access-panel";
import { LinkedPlayerPanel } from "@/components/admin/linked-player-panel";
import { UserSanctionsPanel } from "@/components/admin/user-sanctions-panel";
import { UserReportsPanel } from "@/components/admin/user-reports-panel";
import { UserOrganizationsPanel } from "@/components/admin/user-organizations-panel";
import { ForumMessagesPanel } from "@/components/admin/forum-messages-panel";
import {
  getAdminUserProfile,
  getAdminUserAuthMethods,
  getAdminUserLinkedPlayers,
  getAdminUserOrganizations,
  listUserSanctions,
  listUserReportsReceived,
  listUserReportsSubmitted,
} from "@/lib/admin-user-detail";
import { listUserApiKeys } from "@/lib/admin-api-keys";
import { listGlobalRoles } from "@/lib/admin-users";
import { listAdminForumMessages } from "@/lib/admin-forum-messages";
import { requireAdminPermission, hasAccess } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";
import { FormattedDate } from "@/components/formatted-date";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; userId: string }> }): Promise<Metadata> {
  const { locale, userId } = await params;
  const [profile, t] = await Promise.all([getAdminUserProfile(userId), getTranslations({ locale, namespace: "admin.users" })]);
  return { title: profile ? (profile.username ?? t("noUsername")) : t("title") };
}

const MESSAGES_PAGE_SIZE = 10;

export default async function AdminUserDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; userId: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { locale, userId } = await params;
  const sp = await searchParams;
  const messagesPage = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const access = await requireAdminPermission(locale as AppLocale, PERMISSIONS.usersView);
  const t = await getTranslations({ locale, namespace: "admin.users" });

  const profile = await getAdminUserProfile(userId);
  if (!profile) notFound();

  const canViewConnections = hasAccess(access, PERMISSIONS.usersViewConnections);
  const canViewPlayer = hasAccess(access, PERMISSIONS.playersView);
  const canViewOrganizations = hasAccess(access, PERMISSIONS.organizationsView);
  const canViewSanctions = hasAccess(access, PERMISSIONS.sanctionsView);
  const canIssueSanction = hasAccess(access, PERMISSIONS.sanctionsManage);
  const canViewReports = hasAccess(access, PERMISSIONS.reportsView);
  const canViewApiKeys = hasAccess(access, PERMISSIONS.apiKeysView);
  const canViewForum = hasAccess(access, PERMISSIONS.forumView);
  const canManageForum = hasAccess(access, PERMISSIONS.forumManage);

  const [authMethods, apiKeys, globalRoles, linkedPlayer, userOrganizations, sanctions, reportsReceived, reportsSubmitted, forumMessages] = await Promise.all([
    canViewConnections ? getAdminUserAuthMethods(userId) : Promise.resolve(null),
    canViewApiKeys ? listUserApiKeys(userId) : Promise.resolve([]),
    listGlobalRoles(),
    canViewPlayer ? getAdminUserLinkedPlayers(userId) : Promise.resolve([]),
    canViewOrganizations ? getAdminUserOrganizations(userId) : Promise.resolve([]),
    canViewSanctions ? listUserSanctions(userId) : Promise.resolve([]),
    canViewReports ? listUserReportsReceived(userId) : Promise.resolve([]),
    canViewReports ? listUserReportsSubmitted(userId) : Promise.resolve([]),
    canViewForum
      ? listAdminForumMessages({ q: "", status: "", sort: "createdAt", direction: "desc", page: messagesPage, userId, pageSize: MESSAGES_PAGE_SIZE })
      : Promise.resolve({ rows: [], total: 0 }),
  ]);

  const canManageUsers = hasAccess(access, PERMISSIONS.usersManage);
  const canManageApiKeys = hasAccess(access, PERMISSIONS.apiKeysManage);
  const messagesTotalPages = Math.max(1, Math.ceil(forumMessages.total / MESSAGES_PAGE_SIZE));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back={<AdminBackLink href="/admin/users" label={t("backToList")} />}
        media={
          <Avatar className="size-16">
            <AvatarImage src={profile.image ?? undefined} alt="" />
            <AvatarFallback className="text-xl">{(profile.username ?? "?").charAt(0).toUpperCase()}</AvatarFallback>
          </Avatar>
        }
        badges={profile.roles.map((role) => (
          <RoleNameBadge key={role.id} name={role.name} isSuperAdmin={role.isSuperAdmin} />
        ))}
        title={profile.username ?? t("noUsername")}
        subtitle={canViewConnections ? (profile.email ?? "-") : undefined}
        meta={
          <>
            <PageHeaderMeta icon={<CalendarPlusIcon aria-hidden="true" />}>
              {t.rich("joinedOn", { date: () => <FormattedDate date={profile.createdAt} dateOptions={{ dateStyle: "medium" }} /> })}
            </PageHeaderMeta>
            <PageHeaderMeta icon={<LogInIcon aria-hidden="true" />}>
              {profile.lastLoginAt
                ? t.rich("lastLoginOn", { date: () => <FormattedDate date={profile.lastLoginAt} dateOptions={{ dateStyle: "medium" }} /> })
                : t("neverLoggedIn")}
            </PageHeaderMeta>
          </>
        }
        description={
          profile.bio ? (
            <>
              <span className="mb-1 block text-xs font-semibold tracking-wide text-foreground/70 uppercase">{t("account.bio")}</span>
              {profile.bio}
            </>
          ) : undefined
        }
        footer={
          Object.keys(profile.socials).length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {Object.entries(profile.socials).map(([key, url]) => (
                <Button key={key} variant="outline" size="sm" asChild>
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    <ExternalLinkIcon />
                    <span className="capitalize">{key}</span>
                  </a>
                </Button>
              ))}
            </div>
          ) : undefined
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <UserRolesPanel userId={profile.id} currentRoles={profile.roles} allRoles={globalRoles} canManage={access.isSuperAdmin} />
          {GAMES.map((roleGame) => (
            <UserRolesPanel
              key={roleGame}
              userId={profile.id}
              game={roleGame}
              currentRoles={profile.gameRoles[roleGame]}
              allRoles={globalRoles}
              canManage={access.isSuperAdmin}
            />
          ))}
          <UserAccessPanel kind="author" userId={profile.id} granted={profile.isAuthor} canManage={canManageUsers} />
          <UserAccessPanel kind="dataExplorer" userId={profile.id} granted={profile.dataExplorerEnabled} canManage={canManageUsers} />
          {canViewPlayer && <LinkedPlayerPanel players={linkedPlayer} />}
          {canViewOrganizations && <UserOrganizationsPanel organizations={userOrganizations} />}
        </div>
        <div className="flex flex-col gap-6">
          {canViewConnections && <UserAuthMethodsPanel userId={profile.id} methods={authMethods!} canManage={canManageUsers} />}
          {canViewSanctions && <UserSanctionsPanel userId={profile.id} username={profile.username} sanctions={sanctions} canIssue={canIssueSanction} />}
        </div>
      </div>

      {canViewReports && (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <UserReportsPanel received={reportsReceived} submitted={reportsSubmitted} />
        </div>
      )}

      {canViewApiKeys && <ApiKeysPanel keys={apiKeys} canManage={canManageApiKeys} showUser={false} userId={profile.id} />}

      {canViewForum && (
        <div className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t("messagesPanel.title")}</h2>
          <ForumMessagesPanel
            rows={forumMessages.rows}
            canManage={canManageForum}
            canSanction={canIssueSanction}
            sortable={{ pathname: `/admin/users/${profile.id}`, sort: "createdAt", direction: "desc", query: {} }}
            pagination={{ page: messagesPage, totalPages: messagesTotalPages, total: forumMessages.total }}
          />
        </div>
      )}
    </div>
  );
}
