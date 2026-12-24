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
import { ExternalLinkIcon, UsersIcon } from "lucide-react";
import { PERMISSIONS } from "@gc-stats/db";
import { GAMES } from "@gc-stats/db/game";
import { Link } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { PageHeader, PageHeaderMeta } from "@osthelia/dashboard-ui/components/page-header";
import { getAdminOrganization, getAdminOrganizationMembers } from "@/lib/admin-organizations";
import { listOrganizationAccess } from "@/lib/organization-access-data";
import { listOrganizationRoles } from "@/lib/organization-roles-data";
import { displayLogoUrl, getEntityLogos } from "@/lib/admin-logos";
import { parseEntityId } from "@/lib/entity-id";
import { organizationTagStyle } from "@/lib/organization-tags";
import { requireAdminAccess } from "@/lib/rbac";
import { canOnOrganization, gamesWithPermission, organizationGames } from "@/lib/organization-admin-access";
import { redirect } from "@/i18n/navigation";
import { countryNames } from "@/lib/countries";
import { cn } from "@/lib/utils";
import { GameScope } from "@/lib/use-game";
import type { AppLocale } from "@/i18n/routing";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { AdminEntityLogo } from "@/components/admin/admin-entity-logo";
import { CountryFlag } from "@/components/admin/country-flag";
import { OrganizationEditForm } from "@/components/admin/organization-edit-form";
import { OrganizationMembersPanel } from "@/components/admin/organization-members-panel";
import { OrganizationAccessPanel } from "@/components/admin/organization-access-panel";
import { OrganizationDashboardAccessPanel } from "@/components/admin/organization-dashboard-access-panel";
import { EntityLogoPanel } from "@/components/admin/entity-logo-panel";
import { OrganizationDataExplorerPanel } from "@/components/admin/organization-data-explorer-panel";
import { getOrgExplorerSettings } from "@/lib/data-explorer/org-data";
import { OrganizationDeleteButton } from "@/components/admin/organization-delete-button";
import { isDeletedInOsthelia } from "@/lib/organization-access-data";
import { OstheliaOrganizationNotice } from "@/components/dashboard/osthelia-organization-notice";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; organizationId: string }> }): Promise<Metadata> {
  const { locale, organizationId } = await params;
  const id = parseEntityId(organizationId);
  const organization = id === null ? null : await getAdminOrganization(id);
  if (organization) return { title: organization.name };
  const t = await getTranslations({ locale, namespace: "admin.organizations" });
  return { title: t("title") };
}

export default async function AdminOrganizationPage({ params }: { params: Promise<{ locale: string; organizationId: string }> }) {
  const { locale, organizationId } = await params;
  const id = parseEntityId(organizationId);
  if (id === null) notFound();

  const { userId } = await requireAdminAccess(locale as AppLocale);
  const t = await getTranslations({ locale, namespace: "admin.organizations.edit" });
  const tTags = await getTranslations({ locale, namespace: "admin.organizations.tagOptions" });
  const tGame = await getTranslations({ locale, namespace: "game" });
  const [organization, membersPerGame, accessGrants, roles, logos, explorer] = await Promise.all([
    getAdminOrganization(id),
    Promise.all(GAMES.map(async (game) => ({ game, members: await getAdminOrganizationMembers(game, id) }))),
    listOrganizationAccess(id),
    listOrganizationRoles(id),
    getEntityLogos("organization", id),
    getOrgExplorerSettings(id),
  ]);
  if (!organization) notFound();
  const deletedInOsthelia = await isDeletedInOsthelia(id);

  // One of its games is enough for the organization itself, its members are managed game by game.
  const [viewGames, memberGames, canEditProfile, canManageAccess, canDelete] = await Promise.all([
    gamesWithPermission(userId, PERMISSIONS.organizationsView, organizationGames(organization.games)),
    gamesWithPermission(userId, PERMISSIONS.organizationsManageAccess),
    canOnOrganization(userId, PERMISSIONS.organizationsEdit, organization.games),
    canOnOrganization(userId, PERMISSIONS.organizationsManageAccess, organization.games),
    canOnOrganization(userId, PERMISSIONS.organizationsDelete, organization.games),
  ]);
  if (viewGames.length === 0) redirect({ href: "/admin", locale: locale as AppLocale });
  const currentLogo = logos.find((e) => e.isOngoing && e.isVisible && !e.theme) ?? logos.find((e) => e.isOngoing && e.isVisible) ?? null;
  const country = countryNames(organization.countryCode, organization.secondaryCountryCode, locale as AppLocale);
  const currentMembers = new Set(membersPerGame.flatMap(({ members }) => members.filter((m) => m.isCurrent).map((m) => m.personId))).size;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back={<AdminBackLink href="/admin/organizations" label={t("backToList")} />}
        media={
          <AdminEntityLogo
            src={displayLogoUrl(currentLogo, "organization")}
            alt={organization.name}
            sizeClassName="size-16 text-2xl"
            initial={organization.name}
          />
        }
        badges={
          <>
            {organization.games.map((game) => (
              <Badge key={game} variant="secondary">
                {tGame(game)}
              </Badge>
            ))}
            {organization.tags.map((tag) => (
              <Badge key={tag} variant="outline" className={cn(organizationTagStyle(tag))}>
                {tTags.has(tag) ? tTags(tag) : tag}
              </Badge>
            ))}
          </>
        }
        title={organization.name}
        subtitle={organization.slug}
        meta={
          <>
            {country && (
              <PageHeaderMeta icon={<CountryFlag code={organization.countryCode} secondaryCode={organization.secondaryCountryCode} className="size-3.5" />}>
                {country}
              </PageHeaderMeta>
            )}
            <PageHeaderMeta icon={<UsersIcon aria-hidden="true" />}>{t("currentMembers", { count: currentMembers })}</PageHeaderMeta>
          </>
        }
        description={organization.bio ?? undefined}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href={`/organization/${organization.id}/${organization.slug}`} target="_blank" rel="noopener">
                <ExternalLinkIcon />
                {t("viewPublic")}
              </Link>
            </Button>
            {canDelete && <OrganizationDeleteButton organizationId={organization.id} organizationName={organization.name} />}
          </>
        }
      />

      <OstheliaOrganizationNotice locale={locale} deleted={deletedInOsthelia} />

      {/* disabled on a fieldset cascades to every input/button/select inside it,
          so a view-only admin (organizationsView without organizationsEdit) gets a fully inert
          form instead of a throw on Save. */}
      <fieldset disabled={!canEditProfile} className="contents">
        <OrganizationEditForm organization={organization} />
      </fieldset>

      <EntityLogoPanel
        namespace="admin.organizations.edit"
        entityType="organization"
        entityId={organization.id}
        displayName={organization.name}
        entries={logos}
        canEdit={canEditProfile}
      />

      {!deletedInOsthelia && (
        <>
          <OrganizationAccessPanel organizationId={organization.id} initialMaxPermissions={organization.maxPermissions} canManage={canManageAccess} />

          <OrganizationDashboardAccessPanel organizationId={organization.id} grants={accessGrants} roles={roles} canManage={canManageAccess} />

          <OrganizationDataExplorerPanel
            organizationId={organization.id}
            initialEnabled={explorer?.enabled ?? false}
            initialQuota={explorer?.quota ?? 0}
            canManage={canManageAccess}
          />
        </>
      )}

      {membersPerGame
        .filter(({ game }) => viewGames.includes(game) || memberGames.includes(game))
        .map(({ game, members }) => (
          <GameScope key={game} game={game}>
            <OrganizationMembersPanel
              organizationId={organization.id}
              title={`${t("sectionMembers")} (${tGame(game)})`}
              members={members}
              canManage={memberGames.includes(game)}
            />
          </GameScope>
        ))}
    </div>
  );
}
