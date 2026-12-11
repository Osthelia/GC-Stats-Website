/**
 * GC-Stats - page
 *
 * Public ranking of a point type: the points each team earned in the tournaments bound to it.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { TrophyIcon } from "lucide-react";
import { parseEntityId } from "@/lib/entity-id";
import { abbreviateTournamentName } from "@/lib/home-data";
import { getPointRanking, getPointTypeInfo } from "@/lib/point-ranking";
import { GOLD } from "@/lib/theme-colors";
import { PointsRankingTable } from "@/components/points/points-ranking-table";
import { ThemedLogoImage } from "@/components/site/themed-logo-image";
import { gameFromParams } from "@/lib/game";

type Params = Promise<{ locale: string; game: string; pointTypeId: string; pointTypeSlug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const game = await gameFromParams(params);
  const { pointTypeId } = await params;
  const id = parseEntityId(pointTypeId);
  const info = id === null ? null : await getPointTypeInfo(game, id);
  return info ? { title: info.name } : {};
}

export default async function PointsPage({ params }: { params: Params }) {
  const game = await gameFromParams(params);
  const { pointTypeId } = await params;
  const id = parseEntityId(pointTypeId);
  if (id === null) notFound();

  const info = await getPointTypeInfo(game, id);
  if (!info) notFound();

  const [ranking, t] = await Promise.all([getPointRanking(game, id), getTranslations("pointsPage")]);
  const { tournaments, categories, rows } = ranking;
  const tableTournaments = tournaments.map((tournament) => ({ ...tournament, fullName: tournament.name, name: abbreviateTournamentName(tournament.name) }));

  return (
    <div>
      <div className="border-b border-neutral-800" style={{ background: "var(--gcs-surface-2)" }}>
        <div className="mx-auto flex max-w-[clamp(1500px,88vw,2400px)] items-center gap-5 px-6 py-8">
          <div className="flex h-20 w-20 flex-none items-center justify-center overflow-hidden rounded-xl border border-neutral-800 bg-white/5">
            {info.logoUrl ? (
              <ThemedLogoImage
                dark={info.logoUrl}
                light={info.logoUrlLight ?? info.logoUrl}
                alt={info.name}
                width={80}
                height={80}
                className="h-full w-full object-contain p-2"
              />
            ) : (
              <TrophyIcon className="h-8 w-8" style={{ color: GOLD }} />
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="font-mono text-[10px] tracking-[0.12em] text-neutral-500 uppercase">{t("eyebrow")}</span>
            <h1 className="text-[32px] leading-tight font-black tracking-tight text-[var(--gcs-text)]">{info.name}</h1>
          </div>
        </div>
      </div>

      <div className="mx-auto flex max-w-[clamp(1500px,88vw,2400px)] flex-col gap-6 px-6 py-7 pb-[70px]">
        {rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-neutral-800 px-4 py-10 text-center text-sm text-neutral-500">{t("empty")}</p>
        ) : (
          <PointsRankingTable tournaments={tableTournaments} categories={categories} rows={rows} />
        )}
      </div>
    </div>
  );
}
