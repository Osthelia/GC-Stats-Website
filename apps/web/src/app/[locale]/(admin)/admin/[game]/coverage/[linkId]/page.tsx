/**
 * GC-Stats - page
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PERMISSIONS } from "@gc-stats/db";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { CoverageReview } from "@/components/admin/coverage-review";
import type { AppLocale } from "@/i18n/routing";
import { gameFromParams } from "@/lib/game";
import { loadReview } from "@/lib/open-coverage/review";
import { hasAccess, requireAdminPermission } from "@/lib/rbac";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.coverage" });
  return { title: t("title") };
}

export default async function AdminCoverageLinkPage({ params }: { params: Promise<{ locale: string; game: string; linkId: string }> }) {
  const game = await gameFromParams(params);
  if (game !== "valorant") notFound();
  const { locale, linkId } = await params;
  const access = await requireAdminPermission(locale as AppLocale, PERMISSIONS.coverageView, game);
  const id = Number(linkId);
  const review = Number.isSafeInteger(id) && id > 0 ? await loadReview(id) : null;
  if (!review) notFound();
  const t = await getTranslations({ locale, namespace: "admin.coverage" });
  const canManage = hasAccess(access, PERMISSIONS.coverageManage);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <AdminBackLink href="/admin/coverage" label={t("title")} />
      </div>
      {/* A new snapshot or an apply starts the choices again from what is saved */}
      <CoverageReview
        key={`${review.hash}:${review.appliedAt}`}
        review={review}
        canManage={canManage}
        canApply={canManage && hasAccess(access, PERMISSIONS.tournamentsManage)}
      />
    </div>
  );
}
