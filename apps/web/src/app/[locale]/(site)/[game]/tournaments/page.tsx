/**
 * GC-Stats — page
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getLocale, getTranslations } from "next-intl/server";
import {
  listFeaturedTournaments,
  listPublicTournaments,
  TOURNAMENT_LIST_STATUSES,
  TOURNAMENTS_PAGE_SIZE,
  type SortDirection,
  type TournamentListRow,
  type TournamentListSort,
  type TournamentListStatus,
} from "@/lib/tournament-list-data";
import { Link } from "@/i18n/navigation";
import { ListFilterDropdown } from "@/components/filters/list-filter-dropdown";
import { FilterBarMobileToggle } from "@/components/filters/filter-bar-mobile-toggle";
import { ListPagination } from "@/components/filters/list-pagination";
import { TournamentCard } from "@/components/tournament/tournament-card";
import { staticTitleMetadata } from "@/lib/page-metadata";
import { gameFromParams } from "@/lib/game";

export const generateMetadata = staticTitleMetadata("tournamentsPage.title");

type SortOption = "newest" | "oldest" | "nameAsc" | "nameDesc";
const SORT_OPTIONS: Record<SortOption, { sort: TournamentListSort; direction: SortDirection }> = {
  newest: { sort: "date", direction: "desc" },
  oldest: { sort: "date", direction: "asc" },
  nameAsc: { sort: "name", direction: "asc" },
  nameDesc: { sort: "name", direction: "desc" },
};

export default async function TournamentsPage({
  searchParams,
  params: routeParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  params: Promise<{ game: string }>;
}) {
  const game = await gameFromParams(routeParams);
  const params = await searchParams;
  const [t, tDates, locale] = await Promise.all([getTranslations("tournamentsPage"), getTranslations("tournamentDates"), getLocale()]);

  const raw = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const region = raw(params.region);
  const category = raw(params.category);
  const year = raw(params.year);
  const statusParam = raw(params.status);
  const status: TournamentListStatus | "" = TOURNAMENT_LIST_STATUSES.find((s) => s === statusParam) ?? "";
  const sortParam = raw(params.sort);
  const sort: TournamentListSort = sortParam === "name" ? "name" : "date";
  const directionParam = raw(params.direction);
  const defaultDirection: SortDirection = sort === "name" ? "asc" : "desc";
  const direction: SortDirection = directionParam === "asc" || directionParam === "desc" ? directionParam : defaultDirection;
  const page = Math.max(1, Number(raw(params.page)) || 1);

  const sortOption =
    (Object.keys(SORT_OPTIONS) as SortOption[]).find((k) => SORT_OPTIONS[k].sort === sort && SORT_OPTIONS[k].direction === direction) ?? "newest";

  // Without any filter and with the default sort, live and upcoming tournaments get their own sections
  // and the list below only holds finished ones.
  const sectioned = !region && !category && !year && !status && sortOption === "newest";
  const showFeatured = sectioned && page === 1;

  const [{ rows, total, regions, categories, years }, featured] = await Promise.all([
    listPublicTournaments(game, { region, category, year, status: sectioned ? "finished" : status, sort, direction, page }),
    showFeatured ? listFeaturedTournaments(game) : Promise.resolve(null),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / TOURNAMENTS_PAGE_SIZE));

  const buildHref = (
    overrides: Partial<{
      region: string;
      category: string;
      year: string;
      status: string;
      sort: string;
      direction: string;
      page: number;
    }>,
  ) => {
    const next = {
      region: overrides.region !== undefined ? overrides.region : region,
      category: overrides.category !== undefined ? overrides.category : category,
      year: overrides.year !== undefined ? overrides.year : year,
      status: overrides.status !== undefined ? overrides.status : status,
      sort: overrides.sort !== undefined ? overrides.sort : sort,
      direction: overrides.direction !== undefined ? overrides.direction : direction,
      page: overrides.page !== undefined ? overrides.page : page,
    };
    const qs = new URLSearchParams();
    if (next.region) qs.set("region", next.region);
    if (next.category) qs.set("category", next.category);
    if (next.year) qs.set("year", next.year);
    if (next.status) qs.set("status", next.status);
    if (next.sort !== "date") qs.set("sort", next.sort);
    if (next.direction !== (next.sort === "name" ? "asc" : "desc")) qs.set("direction", next.direction);
    if (next.page !== 1) qs.set("page", String(next.page));
    const s = qs.toString();
    return `/tournaments${s ? `?${s}` : ""}`;
  };

  const statusLabel = (s: TournamentListStatus) => t(s === "live" ? "statusLive" : s === "upcoming" ? "statusUpcoming" : "statusFinished");
  const sortLabel = (k: SortOption) => t(`sortOption.${k}`);

  const activeChips: { key: string; label: string; href: string }[] = [
    ...(status ? [{ key: "status", label: statusLabel(status), href: buildHref({ status: "", page: 1 }) }] : []),
    ...(region ? [{ key: "region", label: region, href: buildHref({ region: "", page: 1 }) }] : []),
    ...(category ? [{ key: "category", label: category, href: buildHref({ category: "", page: 1 }) }] : []),
    ...(year ? [{ key: "year", label: year, href: buildHref({ year: "", page: 1 }) }] : []),
  ];

  const cardLabels = (tour: TournamentListRow) => ({
    live: t("live"),
    upcoming: t("statusUpcoming"),
    teams: t("teamsCount", { count: tour.teamsCount }),
    unknownDates: tDates("unknown"),
  });
  const renderGrid = (list: TournamentListRow[]) => (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {list.map((tour) => (
        <TournamentCard key={tour.id} tournament={tour} game={game} locale={locale} labels={cardLabels(tour)} />
      ))}
    </div>
  );
  const sectionTitle = (title: string, count?: number, action?: { href: string; label: string }) => (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="text-sm font-black tracking-wide text-neutral-50 uppercase">
        {title}
        {count != null && <span className="ml-2 font-mono text-xs font-semibold text-[var(--gcs-text-tertiary)]">{count}</span>}
      </h2>
      {action && (
        <Link href={action.href} className="text-xs font-semibold text-[#e4ae22] transition-opacity hover:opacity-80 active:opacity-60">
          {action.label}
        </Link>
      )}
    </div>
  );

  const hasFeatured = featured != null && (featured.live.length > 0 || featured.upcoming.length > 0);
  const resultsTotal = sectioned ? total + (featured ? featured.live.length + featured.upcomingTotal : 0) : total;

  return (
    <div className="mx-auto max-w-[clamp(1500px,88vw,2400px)] px-6 py-9 pb-[72px]">
      <h1 className="mb-1 text-2xl font-black text-neutral-50">{t("title")}</h1>
      {!sectioned || showFeatured ? (
        <p className="mb-6 text-sm text-[var(--gcs-text-tertiary)]">{t("resultsCount", { count: resultsTotal })}</p>
      ) : (
        <div className="mb-6" />
      )}

      <FilterBarMobileToggle label={t("filtersToggle")} activeCount={activeChips.length}>
        <div className="flex flex-wrap items-end gap-3">
          <ListFilterDropdown
            label={t("filterStatusLabel")}
            defaultLabel={t("filterAllStatuses")}
            defaultHref={buildHref({ status: "", page: 1 })}
            activeLabel={status ? statusLabel(status) : null}
            options={TOURNAMENT_LIST_STATUSES.map((s) => ({ value: s, label: statusLabel(s), href: buildHref({ status: s, page: 1 }) }))}
          />
          <ListFilterDropdown
            label={t("filterRegionLabel")}
            defaultLabel={t("filterAllRegions")}
            defaultHref={buildHref({ region: "", page: 1 })}
            activeLabel={region || null}
            options={regions.map((r) => ({ value: r, label: r, href: buildHref({ region: r, page: 1 }) }))}
          />
          <ListFilterDropdown
            label={t("filterCategoryLabel")}
            defaultLabel={t("filterAllCategories")}
            defaultHref={buildHref({ category: "", page: 1 })}
            activeLabel={category || null}
            options={categories.map((c) => ({ value: c, label: c, href: buildHref({ category: c, page: 1 }) }))}
            search={{ placeholder: t("filterCategorySearch"), noResult: t("filterCategoryNoResult") }}
          />
          <ListFilterDropdown
            label={t("filterYearLabel")}
            defaultLabel={t("filterAllYears")}
            defaultHref={buildHref({ year: "", page: 1 })}
            activeLabel={year || null}
            options={years.map((y) => ({ value: String(y), label: String(y), href: buildHref({ year: String(y), page: 1 }) }))}
          />
          <div className="sm:ml-auto">
            <ListFilterDropdown
              label={t("sortLabel")}
              defaultLabel={sortLabel("newest")}
              defaultHref={buildHref({ sort: "date", direction: "desc", page: 1 })}
              activeLabel={sortOption === "newest" ? null : sortLabel(sortOption)}
              options={(["oldest", "nameAsc", "nameDesc"] as SortOption[]).map((k) => ({
                value: k,
                label: sortLabel(k),
                href: buildHref({ sort: SORT_OPTIONS[k].sort, direction: SORT_OPTIONS[k].direction, page: 1 }),
              }))}
            />
          </div>
        </div>
      </FilterBarMobileToggle>

      {activeChips.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center gap-2">
          {activeChips.map((chip) => (
            <Link
              key={chip.key}
              href={chip.href}
              aria-label={t("removeFilter", { name: chip.label })}
              className="flex items-center gap-1.5 rounded-full border border-[#e4ae22]/40 bg-[#e4ae22]/10 px-3 py-1 text-xs font-semibold text-[#e4ae22] transition-colors hover:bg-[#e4ae22]/20 active:scale-95"
            >
              {chip.label}
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </Link>
          ))}
          <Link
            href="/tournaments"
            className="rounded-full px-3 py-1 text-xs font-semibold text-[var(--gcs-text-tertiary)] transition-colors hover:text-neutral-50 active:scale-95"
          >
            {t("resetFilters")}
          </Link>
        </div>
      )}

      {hasFeatured && (
        <div className="mb-10 flex flex-col gap-8">
          {featured.live.length > 0 && (
            <section>
              {sectionTitle(t("sectionLive"), featured.live.length)}
              {renderGrid(featured.live)}
            </section>
          )}
          {featured.upcoming.length > 0 && (
            <section>
              {sectionTitle(
                t("sectionUpcoming"),
                featured.upcomingTotal,
                featured.upcomingTotal > featured.upcoming.length
                  ? { href: buildHref({ status: "upcoming", page: 1 }), label: t("seeAllUpcoming") }
                  : undefined,
              )}
              {renderGrid(featured.upcoming)}
            </section>
          )}
        </div>
      )}

      {sectioned && sectionTitle(t("sectionFinished"), total)}

      {rows.length === 0 ? (
        <p className="rounded-xl border border-neutral-800 bg-[var(--gcs-surface)] px-4 py-10 text-center text-sm text-[var(--gcs-text-tertiary)]">
          {t("noResults")}
        </p>
      ) : (
        renderGrid(rows)
      )}

      <ListPagination
        page={page}
        totalPages={totalPages}
        prevHref={buildHref({ page: page - 1 })}
        nextHref={buildHref({ page: page + 1 })}
        previousLabel={t("previous")}
        nextLabel={t("next")}
        pageOfLabel={t("pageOf", { page, total: totalPages })}
      />
    </div>
  );
}
