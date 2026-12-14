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
import { Link } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { PageHeader } from "@osthelia/dashboard-ui/components/page-header";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { getStageEditorData } from "@/lib/admin-bracket-editor-data";
import { requireAdminPermission } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";
import { BracketEditorCanvas } from "@/components/admin/bracket-editor/bracket-editor-canvas";
import { gameFromParams } from "@/lib/game";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; stageId: string; game: string }> }): Promise<Metadata> {
  const game = await gameFromParams(params);
  const { locale, stageId } = await params;
  const id = Number(stageId);
  const data = Number.isInteger(id) ? await getStageEditorData(game, id) : null;
  if (data) return { title: data.stageName };
  const t = await getTranslations({ locale, namespace: "admin.tournaments.editor" });
  return { title: t("title") };
}

export default async function AdminBracketEditorPage({ params }: { params: Promise<{ locale: string; tournamentId: string; stageId: string; game: string }> }) {
  const game = await gameFromParams(params);
  const { locale, tournamentId, stageId } = await params;
  const id = Number(stageId);
  if (!Number.isInteger(id)) notFound();

  const [, t, data] = await Promise.all([
    requireAdminPermission(locale as AppLocale, PERMISSIONS.tournamentsManage, game),
    getTranslations({ locale, namespace: "admin.tournaments.editor" }),
    getStageEditorData(game, id),
  ]);
  if (!data) notFound();

  const swissContainers = data.containers.filter((c) => c.containerType === "group" && (c.config as { type?: string } | null)?.type === "swiss");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        variant="plain"
        back={<AdminBackLink href={`/admin/tournaments/${tournamentId}/bracket-editor`} label={t("backToTournament")} />}
        title={data.stageName}
        subtitle={t("subtitle")}
        actions={
          <Button variant="outline" asChild>
            <Link href={`/admin/tournaments/${tournamentId}/stages/${stageId}/legacy-import`}>{t("legacyImportLink")}</Link>
          </Button>
        }
      />

      {swissContainers.length > 0 && (
        <p className="rounded-md border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
          {t("swissContainersNotice", { names: swissContainers.map((c) => c.name).join(", ") })}
        </p>
      )}

      <BracketEditorCanvas
        tournamentId={Number(tournamentId)}
        stageId={data.stageId}
        stageStatus={data.stageStatus}
        containers={data.containers}
        initialMatches={data.matches}
        initialEdges={data.edges}
        entrants={data.entrants}
      />
    </div>
  );
}
