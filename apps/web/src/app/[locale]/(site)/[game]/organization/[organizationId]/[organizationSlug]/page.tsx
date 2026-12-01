/**
 * GC-Stats — page
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { parseEntityId } from "@/lib/entity-id";
import { redirectIfOrganizationLinked } from "@/lib/organization-team-link";
import {
  getOrganizationPageInfo,
  getOrganizationMembers,
  getOrganizationStreamChannels,
  getOrganizationVods,
  getOrganizationNews,
  getOrganizationTournaments,
} from "@/lib/organization-page-data";
import { OrganizationHeader } from "@/components/organization/organization-header";
import { OrganizationMembers } from "@/components/organization/organization-members";
import { OrganizationStreamsPanel } from "@/components/organization/organization-streams-panel";
import { OrganizationTournamentsPanel } from "@/components/organization/organization-tournaments-panel";
import { OrganizationVodsPanel } from "@/components/organization/organization-vods-panel";
import { PressPanel } from "@/components/press/press-panel";
import type { AppLocale } from "@/i18n/routing";
import type { Metadata } from "next";
import { organizationPageMetadata } from "@/lib/page-metadata";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; organizationId: string }> }): Promise<Metadata> {
  const { locale, organizationId } = await params;
  return organizationPageMetadata(locale, organizationId);
}

// `/organization/{id}/{slug}` — two separate path segments, like team/player/
// tournament (see lib/entity-id.ts). `organizationSlug` itself is never read
// back (cosmetic only, never validated), only re-derived from the real name
// so in-page links stay well-formed even from a stale shared URL.
export default async function OrganizationPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string; organizationSlug: string; game: string }>;
}) {
  const game = await gameFromParams(params);
  const { locale, organizationId } = await params;
  const id = parseEntityId(organizationId);
  if (id === null) notFound();

  const organization = await getOrganizationPageInfo(id);
  if (!organization) notFound();
  await redirectIfOrganizationLinked(game, id, locale);

  const basePath = `${organization.id}/${organization.slug}`;

  const [members, streams, vods, articles, organizedTournaments, t] = await Promise.all([
    getOrganizationMembers(game, id),
    getOrganizationStreamChannels(game, id),
    getOrganizationVods(game, id),
    getOrganizationNews(game, id, organization.name, locale as AppLocale),
    getOrganizationTournaments(game, id, locale as AppLocale),
    getTranslations("organizationPage"),
  ]);

  return (
    <div>
      <OrganizationHeader organization={organization} segment={basePath} activeTab="overview" memberCount={members.current.length} />

      <div className="mx-auto flex max-w-[clamp(1500px,88vw,2400px)] flex-col gap-10 px-6 py-7 pb-[70px]">
        <OrganizationTournamentsPanel tournaments={organizedTournaments} game={game} />

        <div className="grid grid-cols-1 gap-7 md:grid-cols-3">
          <OrganizationStreamsPanel channels={streams} />
          <OrganizationVodsPanel vods={vods} />
          {articles.length > 0 && <PressPanel items={articles} title={t("news")} emptyLabel={t("noNews")} langNote={t("newsLangNote")} />}
        </div>

        <OrganizationMembers current={members.current} formers={members.formers} />
      </div>
    </div>
  );
}
