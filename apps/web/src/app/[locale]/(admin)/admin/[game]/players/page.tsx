/**
 * GC-Stats — page
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PERMISSIONS } from "@gc-stats/db";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Link } from "@/i18n/navigation";
import { listAdminPlayers, PLAYERS_PAGE_SIZE, type PlayerSort, type ActiveWithin, type StatusFilter } from "@/lib/admin-players";
import { getEntityLogosBatch } from "@/lib/admin-logos";
import { requireAdminPermission, hasAccess } from "@/lib/rbac";
import type { AppLocale } from "@/i18n/routing";
import { CreatePlayerDialog } from "@/components/admin/create-player-dialog";
import { PlayersTable } from "@/components/admin/players-table";
import { gameFromParams } from "@/lib/game";

const SORT_VALUES: PlayerSort[] = ["name", "country", "team", "lastActivity"];
const ACTIVE_WITHIN_VALUES: ActiveWithin[] = ["60d", "120d"];
const STATUS_VALUES: StatusFilter[] = ["active", "inactive"];

type SearchParams = { q?: string; sort?: string; direction?: string; activeWithin?: string; status?: string; page?: string };

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.players" });
  return { title: t("title") };
}

export default async function AdminPlayersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; game: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const game = await gameFromParams(params);
  const { locale } = await params;
  const sp = await searchParams;
  const access = await requireAdminPermission(locale as AppLocale, PERMISSIONS.playersView, game);
  const t = await getTranslations({ locale, namespace: "admin.players" });

  const q = (sp.q ?? "").trim();
  const sort = (SORT_VALUES as string[]).includes(sp.sort ?? "") ? (sp.sort as PlayerSort) : "name";
  const direction = sp.direction === "desc" ? "desc" : "asc";
  const activeWithin = (ACTIVE_WITHIN_VALUES as string[]).includes(sp.activeWithin ?? "") ? (sp.activeWithin as ActiveWithin) : "";
  const status = (STATUS_VALUES as string[]).includes(sp.status ?? "") ? (sp.status as StatusFilter) : "";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const { rows, total } = await listAdminPlayers(game, { q, sort, direction, activeWithin, status, page });
  const totalPages = Math.max(1, Math.ceil(total / PLAYERS_PAGE_SIZE));

  // Current photo of each listed player: the ongoing visible one, theme agnostic first.
  const logos = await getEntityLogosBatch(
    "person",
    rows.map((player) => player.id),
  );
  const players = rows.map((player) => {
    const entries = logos.get(player.id) ?? [];
    const current = entries.find((e) => e.isOngoing && e.isVisible && !e.theme) ?? entries.find((e) => e.isOngoing && e.isVisible) ?? null;
    return { ...player, logoUrl: current?.thumbnailUrl ?? null };
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>

      <PlayersTable
        players={players}
        sortable={{ pathname: "/admin/players", sort, direction, query: { q, activeWithin, status } }}
        pagination={{ page, totalPages, total }}
        actions={
          <>
            {hasAccess(access, PERMISSIONS.playersMerge) && (
              <Button variant="outline" asChild>
                <Link href="/admin/players/duplicates">{t("duplicatesLink")}</Link>
              </Button>
            )}
            {hasAccess(access, PERMISSIONS.playersCreate) && <CreatePlayerDialog />}
          </>
        }
        search={{
          placeholder: t(game === "lol" ? "searchPlaceholderLol" : "searchPlaceholder"),
          value: q,
          filters: [
            {
              key: "activeWithin",
              value: activeWithin,
              label: t("activeWithinLabel"),
              options: [
                { value: "", label: t("activeWithinAny") },
                { value: "60d", label: t("activeWithin60") },
                { value: "120d", label: t("activeWithin120") },
              ],
            },
            {
              key: "status",
              value: status,
              label: t("statusLabel"),
              options: [
                { value: "", label: t("statusAny") },
                { value: "active", label: t("statusActive") },
                { value: "inactive", label: t("statusInactive") },
              ],
            },
          ],
        }}
      />
    </div>
  );
}
