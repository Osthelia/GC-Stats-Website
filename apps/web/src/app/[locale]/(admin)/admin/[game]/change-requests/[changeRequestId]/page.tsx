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
import { CalendarIcon, UserIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { PageHeader, PageHeaderMeta } from "@osthelia/dashboard-ui/components/page-header";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { ChangeRequestNetworks } from "@/components/admin/change-request-networks";
import { getAdminChangeRequestDetail } from "@/lib/admin-change-requests";
import { listChangeRequestMessages } from "@/lib/change-request-messages";
import { requireAdminPermission, hasAccess } from "@/lib/rbac";
import { ChangeRequestDetailPanel } from "@/components/admin/change-request-detail-panel";
import type { AppLocale } from "@/i18n/routing";
import { FormattedDate } from "@/components/formatted-date";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.changeRequests" });
  return { title: t("title") };
}

export default async function AdminChangeRequestDetailPage({ params }: { params: Promise<{ locale: string; changeRequestId: string; game: string }> }) {
  const game = await gameFromParams(params);
  const { locale, changeRequestId } = await params;
  const id = Number.parseInt(changeRequestId, 10);
  if (!Number.isFinite(id)) notFound();

  const access = await requireAdminPermission(locale as AppLocale, PERMISSIONS.changeRequestsView, game);
  const t = await getTranslations({ locale, namespace: "admin.changeRequests" });

  const detail = await getAdminChangeRequestDetail(game, id);
  if (!detail) notFound();

  const messages = await listChangeRequestMessages(game, id);
  const canManage = hasAccess(access, PERMISSIONS.changeRequestsManage);
  const subjectHref = detail.subjectType === "team" ? `/admin/teams/${detail.subjectId}` : `/admin/players/${detail.subjectId}`;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back={<AdminBackLink href="/admin/change-requests" label={t("detail.backToList")} />}
        badges={<Badge variant="secondary">{detail.subjectType === "team" ? t("subjectTeam") : t("subjectPerson")}</Badge>}
        title={
          detail.subjectLabel ? (
            <Link href={subjectHref} className="underline-offset-4 hover:underline focus-visible:underline active:opacity-70">
              {detail.subjectLabel}
            </Link>
          ) : (
            t("unknownSubject", { id: detail.subjectId })
          )
        }
        meta={
          <>
            <PageHeaderMeta icon={<UserIcon aria-hidden="true" />}>
              {detail.requestedByUsername ? t("detail.requestedBy", { username: detail.requestedByUsername }) : t("detail.requestedByUnknown")}
            </PageHeaderMeta>
            <PageHeaderMeta icon={<CalendarIcon aria-hidden="true" />}>
              <FormattedDate date={detail.createdAt} mode="datetime" />
            </PageHeaderMeta>
            {detail.requestedByUsername && (
              <PageHeaderMeta className={detail.requesterPlayer?.matchesSubject ? "text-emerald-500" : undefined}>
                {!detail.requesterPlayer
                  ? t("detail.requesterNoPlayer")
                  : t(
                      `detail.${detail.subjectType === "team" ? "requesterTeam" : "requesterPlayer"}${detail.requesterPlayer.matchesSubject ? "Match" : "Other"}` as "detail.requesterPlayerMatch",
                      { handle: detail.requesterPlayer.handle },
                    )}
              </PageHeaderMeta>
            )}
          </>
        }
        description={
          <>
            <span className="font-medium text-foreground">{t("detail.reason")}: </span>
            {detail.reason || t("detail.noReason")}
          </>
        }
        footer={<ChangeRequestNetworks detail={detail} />}
      />

      <ChangeRequestDetailPanel detail={detail} canManage={canManage} messages={messages} />
    </div>
  );
}
