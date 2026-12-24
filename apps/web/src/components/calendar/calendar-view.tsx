/**
 * GC-Stats - calendar-view
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { GAME_INFO, type GameSlug } from "@gc-stats/db/game";
import { listViewableGames } from "@/lib/rbac";
import { getPreferredGame } from "@/lib/game";
import EventCalendar from "@/components/calendar/event-calendar";
import {
  getCalendarMonth,
  getCalendarTeam,
  getCalendarTournamentFacets,
  isCalendarDate,
  isCalendarMonth,
  offsetCalendarMonth,
  parseCalendarTeamId,
  type CalendarFilters,
} from "@/lib/calendar-data";
import { getTranslations } from "next-intl/server";
import { FilterPill } from "@/components/filters/filter-pill";
import { FilterBar, FilterBarRow } from "@/components/filters/filter-bar";
import { CalendarTeamFilter } from "@/components/calendar/calendar-team-filter";

export type CalendarSearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Calendar of one game, or of every game the viewer can open when `game` is null. */
export async function CalendarView({ game, searchParams }: { game: GameSlug | null; searchParams: CalendarSearchParams }) {
  const params = await searchParams;
  const basePath = game ? `/${game}/calendar` : "/calendar";
  const viewable = (await listViewableGames()).map((entry) => entry.game);
  const shownGames = game ? [game] : viewable;
  // The game the "one game" switch goes back to.
  const scopeGame = game ?? (await getPreferredGame());
  const t = await getTranslations("tournamentsPage");
  const calendarT = await getTranslations("calendar");
  const navT = await getTranslations("nav");
  const raw = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const requestedShow = raw(params.show);
  const show = requestedShow === "matches" || requestedShow === "tournaments" ? requestedShow : "";
  const filters: CalendarFilters = {
    region: raw(params.region),
    category: raw(params.category),
    // Teams belong to one game, so the team filter only exists on a game calendar.
    teamId: game ? parseCalendarTeamId(raw(params.team)) : undefined,
  };
  const requestedMonth = raw(params.month);
  const view = raw(params.view) === "week" ? "week" : "month";
  const requestedDate = raw(params.date);
  const validDate = isCalendarDate(requestedDate) ? requestedDate : undefined;
  const today = new Date().toISOString().slice(0, 10);
  const month = view === "week" && validDate ? validDate.slice(0, 7) : isCalendarMonth(requestedMonth) ? requestedMonth : today.slice(0, 7);
  const date = validDate?.startsWith(month) ? validDate : today.startsWith(month) ? today : `${month}-14`;
  const previousMonth = offsetCalendarMonth(month, -1);
  const nextMonth = offsetCalendarMonth(month, 1);
  const [monthsEvents, gameFacets, selectedTeam] = await Promise.all([
    Promise.all([previousMonth, month, nextMonth].flatMap((month) => shownGames.map((shown) => getCalendarMonth(shown, month, filters)))),
    Promise.all(shownGames.map((shown) => getCalendarTournamentFacets(shown))),
    !game || filters.teamId === undefined ? null : getCalendarTeam(game, filters.teamId),
  ]);
  // Deduplicate events across months.
  const events = [...new Map(monthsEvents.flat().map((event) => [event.id, event])).values()].filter(
    (event) => !show || event.allDay === (show === "tournaments"),
  );
  // With several games on one calendar, each event says which one it belongs to.
  if (!game && shownGames.length > 1) {
    for (const [index, event] of events.entries()) {
      events[index] = { ...event, title: `${GAME_INFO[event.extendedProps.game].shortName} · ${event.title}` };
    }
  }
  const { region, category } = filters;
  const regions = [...new Set(gameFacets.flatMap((facets) => facets.regions))].sort();
  const categories = [...new Set(gameFacets.flatMap((facets) => facets.categories))].sort();
  const buildHref = (overrides: Partial<Pick<CalendarFilters, "region" | "category"> & { show: string }>) => {
    const query = new URLSearchParams({ month });
    if (view === "week") {
      query.set("view", "week");
      query.set("date", date);
    }
    if (filters.teamId !== undefined) query.set("team", String(filters.teamId));
    for (const [key, value] of Object.entries({ region, category, show, ...overrides })) {
      if (value) query.set(key, value);
    }
    return `${basePath}?${query}`;
  };

  const scopeHref = (path: string) => {
    const query = new URLSearchParams({ month });
    if (view === "week") {
      query.set("view", "week");
      query.set("date", date);
    }
    for (const [key, value] of Object.entries({ region, category, show })) {
      if (value) query.set(key, value);
    }
    return `${path}?${query}`;
  };
  const scopes =
    viewable.length > 1
      ? [
          { href: scopeHref(`/${scopeGame}/calendar`), label: GAME_INFO[scopeGame].name, active: !!game },
          { href: scopeHref("/calendar"), label: calendarT("allGames"), active: !game },
        ]
      : [];

  return (
    <div className="mx-auto max-w-350 space-y-12 px-6 py-9">
      <FilterBar
        mobileToggle={{
          label: t("filtersToggle"),
          activeCount: [region, category, filters.teamId, show].filter(Boolean).length,
        }}
      >
        {game && (
          <FilterBarRow label={calendarT("filterTeamLabel")}>
            <CalendarTeamFilter
              game={game}
              selectedTeam={filters.teamId === undefined ? null : (selectedTeam ?? { id: filters.teamId, name: calendarT("teamUnavailable") })}
            />
          </FilterBarRow>
        )}
        <FilterBarRow label={calendarT("showEvents")}>
          <FilterPill href={buildHref({ show: "" })} active={!show} label={calendarT("both")} />
          <FilterPill href={buildHref({ show: "tournaments" })} active={show === "tournaments"} label={navT("tournaments")} />
          <FilterPill href={buildHref({ show: "matches" })} active={show === "matches"} label={navT("matches")} />
        </FilterBarRow>
        <FilterBarRow label={t("filterRegionLabel")}>
          <FilterPill href={buildHref({ region: "" })} active={!region} label={t("filterAllRegions")} />
          {regions.map((r) => (
            <FilterPill key={r} href={buildHref({ region: r })} active={region === r} label={r} />
          ))}
        </FilterBarRow>

        <FilterBarRow label={t("filterCategoryLabel")}>
          <FilterPill href={buildHref({ category: "" })} active={!category} label={t("filterAllCategories")} />
          {categories.map((c) => (
            <FilterPill key={c} href={buildHref({ category: c })} active={category === c} label={c} />
          ))}
        </FilterBarRow>
      </FilterBar>
      <EventCalendar
        month={month}
        date={date}
        view={view}
        previousMonth={previousMonth}
        nextMonth={nextMonth}
        events={events}
        basePath={basePath}
        scopes={scopes}
      />
    </div>
  );
}
