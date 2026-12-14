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
import { requireAuthorAdminAccess } from "@/lib/dashboard-rbac";
import { getDashboardAuthor } from "@/lib/dashboard-authors-data";
import { listDashboardNewsArticles } from "@/lib/dashboard-news-data";
import { parseEntityId } from "@/lib/entity-id";
import type { AppLocale } from "@/i18n/routing";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { PageHeader, PageHeaderMeta } from "@osthelia/dashboard-ui/components/page-header";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { OrgLogoTile } from "@/components/dashboard/org-logo";
import { NewsListTable } from "@/components/dashboard/news/news-list-table";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "dashboard.authors" });
  return { title: t("profileTitle") };
}

export default async function DashboardAuthorDetailPage({ params }: { params: Promise<{ locale: string; authorId: string; game: string }> }) {
  const game = await gameFromParams(params);
  const { locale, authorId: rawAuthorId } = await params;
  const authorId = parseEntityId(rawAuthorId);
  if (authorId === null) notFound();

  await requireAuthorAdminAccess(locale as AppLocale);

  const [author, articles, t] = await Promise.all([
    getDashboardAuthor(game, authorId),
    listDashboardNewsArticles(game, { authorId }),
    getTranslations({ locale, namespace: "dashboard.authors" }),
  ]);
  if (!author) notFound();

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        back={<AdminBackLink href="/dashboard/authors" label={t("backToList")} />}
        media={<OrgLogoTile name={author.name} logoUrl={author.logoUrl} darkLogoUrl={author.darkLogoUrl} className="size-16 text-2xl" />}
        badges={<Badge variant={author.isAuthor ? "success" : "outline"}>{author.isAuthor ? t("accessGranted") : t("accessNone")}</Badge>}
        title={author.name}
        subtitle={<span className="font-mono text-xs">{author.slug}</span>}
        meta={
          <>
            <PageHeaderMeta>
              {t("columnAccount")}: {author.username ? `@${author.username}` : t("noAccount")}
            </PageHeaderMeta>
            <PageHeaderMeta>
              {t("columnIndividual")}: {articles.length}
            </PageHeaderMeta>
            <PageHeaderMeta>
              {t("columnOrganization")}: {author.organizationCount}
            </PageHeaderMeta>
          </>
        }
        description={author.bio?.trim() ? author.bio : t("noBio")}
      />

      <NewsListTable
        articles={articles}
        listHref={`/dashboard/authors/${author.id}`}
        canCreate={false}
        canEdit={false}
        showHeader={false}
        publicHref={author.username ? `/user/${author.username}/news` : undefined}
      />
    </div>
  );
}
