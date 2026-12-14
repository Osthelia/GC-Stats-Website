/**
 * GC-Stats - game-search-dialog
 *
 * Searches the Riot games to pick the one of a map: one or all suggested players, any profile or a Riot ID,
 * then the games played on the map, those of the match day first, with their preview.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronDownIcon } from "lucide-react";
import { useGame } from "@/lib/use-game";
import { cn } from "@/lib/utils";
import { mapSplashUrl } from "@/lib/valorant-maps";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@osthelia/dashboard-ui/components/dialog";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminField } from "@/components/admin/admin-field";
import { PersonPicker } from "@/components/admin/person-picker";
import { GameSearchPreview, useGameSides } from "@/components/admin/game-search-preview";
import { searchPeopleForMapFetch } from "@/actions/admin-ghost-matches";
import {
  getGamePreviews,
  getSuggestedPlayers,
  searchGamesOfPerson,
  searchGamesOfRiotId,
  searchGamesOfSuggested,
  type FoundGame,
  type GamePreview,
  type GameSearchError,
  type RiotIdFieldErrors,
  type SuggestedTeam,
} from "@/actions/admin-game-search";
import type { MatchSide } from "@/lib/match-page-data";

const PAGE_SIZE = 8;
// Pages read in a row while none of their games was played on the map.
const MAX_EMPTY_PAGES = 3;

type Sides = { a: MatchSide | null; b: MatchSide | null };

function GameCard({
  preview,
  sides,
  expanded,
  onToggle,
  onUse,
}: {
  preview: GamePreview;
  sides: Sides;
  expanded: boolean;
  onToggle: () => void;
  onUse: () => void;
}) {
  const t = useTranslations("admin.tournaments.matches.gameSearch");
  const format = useFormatter();
  const shown = useGameSides(preview, sides.a, sides.b);
  const art = mapSplashUrl(preview.mapName);

  return (
    <li className={cn("overflow-hidden rounded-xl border", expanded && "border-primary")}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className="relative block w-full cursor-pointer bg-muted text-left transition outline-none hover:brightness-110 focus-visible:ring-3 focus-visible:ring-ring/50 active:brightness-90"
      >
        {art && (
          <>
            {}
            <img src={art} alt="" className="absolute inset-0 h-full w-full object-cover" />
            <span className="absolute inset-0 bg-black/65" />
          </>
        )}
        <span className={cn("relative flex items-center gap-3 px-3 py-3", art && "text-white")}>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold uppercase">{preview.mapName}</span>
            <span className="block text-xs opacity-80">{format.dateTime(new Date(preview.startedAt), { dateStyle: "medium", timeStyle: "short" })}</span>
          </span>
          {preview.usedByAnotherMap && <Badge variant="secondary">{t("alreadyUsed")}</Badge>}
          <span className="min-w-0 truncate text-sm">{shown[0].displayName}</span>
          <span className="text-lg font-black tabular-nums">
            {preview.teams[0].score} - {preview.teams[1].score}
          </span>
          <span className="min-w-0 truncate text-sm">{shown[1].displayName}</span>
          <ChevronDownIcon className={cn("size-4 shrink-0 transition-transform", expanded && "rotate-180")} />
        </span>
      </button>
      {expanded && (
        <div className="flex flex-col gap-3 border-t p-3">
          <GameSearchPreview preview={preview} sides={shown} />
          <div className="flex justify-end">
            <Button size="sm" disabled={preview.usedByAnotherMap} onClick={onUse}>
              {t("use")}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

export function GameSearchDialog({
  mapId,
  open,
  onOpenChange,
  onSelect,
}: {
  mapId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (apiMatchId: string) => void;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.matches.gameSearch");
  const format = useFormatter();
  const [teams, setTeams] = useState<SuggestedTeam[] | null>(null);
  const [selected, setSelected] = useState<number | "all" | "riotId" | null>(null);
  const [person, setPerson] = useState<{ id: number; handle: string } | null>(null);
  const [gameName, setGameName] = useState("");
  const [tagLine, setTagLine] = useState("");
  const [fieldErrors, setFieldErrors] = useState<RiotIdFieldErrors>({});
  const [found, setFound] = useState<FoundGame[] | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [shownCount, setShownCount] = useState(0);
  const [previews, setPreviews] = useState<GamePreview[]>([]);
  const [sides, setSides] = useState<Sides>({ a: null, b: null });
  const [unreadable, setUnreadable] = useState(0);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Only the latest search may write its results
  const requestId = useRef(0);

  function errorText(searchError: GameSearchError): string {
    if (searchError.kind !== "relay") return t(`error.${searchError.kind}`);
    return searchError.relayError.kind === "rateLimited" ? t("error.rateLimited") : t("error.relay");
  }

  function reset() {
    requestId.current++;
    setFound(null);
    setWarnings([]);
    setPreviews([]);
    setShownCount(0);
    setUnreadable(0);
    setExpanded(null);
    setError(null);
    setLoading(false);
  }

  useEffect(() => {
    if (!open) return;
    reset();
    setTeams(null);
    setSelected(null);
    setPerson(null);
    setGameName("");
    setTagLine("");
    setFieldErrors({});
    const id = requestId.current;
    getSuggestedPlayers(game, mapId)
      .then((result) => {
        if (id !== requestId.current) return;
        if (result.ok) setTeams(result.teams);
        else {
          setTeams([]);
          setError(errorText(result.error));
        }
      })
      .catch(() => setError(t("error.unexpected")));
    // reset, errorText and t change on every render, the dialog only reloads when it opens or the map changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mapId]);

  /** Reads every game of the match day, then goes on until at least one game of the map shows. */
  async function loadPages(games: FoundGame[], from: number, id: number) {
    const matchDayCount = games.filter((g) => g.onMatchDay).length;
    let next = from;
    let added = 0;
    do {
      const result = await getGamePreviews(
        game,
        mapId,
        games.slice(next, next + PAGE_SIZE).map((g) => g.matchId),
      );
      if (id !== requestId.current) return;
      if (!result.ok) {
        setError(errorText(result.error));
        return;
      }
      next += PAGE_SIZE;
      added += result.previews.length;
      setSides((previous) => ({ a: result.a ?? previous.a, b: result.b ?? previous.b }));
      setPreviews((previous) => [...previous, ...result.previews]);
      setUnreadable((previous) => previous + result.unreadable);
      setShownCount(next);
    } while (next < games.length && (next < matchDayCount || (added === 0 && next - from < MAX_EMPTY_PAGES * PAGE_SIZE)));
  }

  async function runSearch(search: () => ReturnType<typeof searchGamesOfRiotId>) {
    reset();
    setFieldErrors({});
    const id = requestId.current;
    setLoading(true);
    try {
      const result = await search();
      if (id !== requestId.current) return;
      if (!result.ok) {
        if ("fieldErrors" in result) setFieldErrors(result.fieldErrors);
        else setError(errorText(result.error));
        return;
      }
      setFound(result.games);
      const { players, limited, since } = result.history;
      setWarnings([
        ...(limited === 0 || since === null
          ? []
          : [
              players === 1
                ? t("historyStartsAt", { date: format.dateTime(new Date(since), { dateStyle: "medium" }) })
                : t("historyLimited", { count: limited, total: players }),
            ]),
        ...(result.incomplete ? [t("incomplete")] : []),
      ]);
      await loadPages(result.games, 0, id);
    } catch {
      if (id === requestId.current) setError(t("error.unexpected"));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }

  async function loadMore() {
    if (!found) return;
    const id = requestId.current;
    setError(null);
    setLoading(true);
    try {
      await loadPages(found, shownCount, id);
    } catch {
      if (id === requestId.current) setError(t("error.unexpected"));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }

  function searchPerson(personId: number) {
    setSelected(personId);
    void runSearch(() => searchGamesOfPerson(game, mapId, personId));
  }

  const matchDayIds = new Set(found?.filter((g) => g.onMatchDay).map((g) => g.matchId));
  const sections = [
    { key: "matchDay", games: previews.filter((p) => matchDayIds.has(p.matchId)) },
    { key: "otherGames", games: previews.filter((p) => !matchDayIds.has(p.matchId)) },
  ] as const;

  const fieldError = (field: keyof RiotIdFieldErrors) => (fieldErrors[field] ? t(`fieldError.${field}.${fieldErrors[field]}`) : undefined);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          {teams === null && <Spinner className="mx-auto size-5 text-muted-foreground" aria-label={t("loading")} />}
          {teams && teams.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2">
              {teams.map((team) => (
                <div key={team.entrantId} className="flex flex-col gap-2">
                  <h3 className="text-sm font-semibold">{team.name}</h3>
                  {team.players.length === 0 && <p className="text-sm text-muted-foreground">{t("noSuggestion")}</p>}
                  <div className="flex flex-wrap gap-1.5">
                    {team.players.map((player) => (
                      <Button
                        key={player.personId}
                        size="sm"
                        variant={selected === player.personId ? "default" : "outline"}
                        disabled={!player.hasAccount}
                        title={!player.hasAccount ? t("noAccountHint") : player.playedLastGame ? t("playedLastGame") : undefined}
                        onClick={() => searchPerson(player.personId)}
                      >
                        {player.handle}
                      </Button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {teams?.some((team) => team.players.some((player) => player.hasAccount)) && (
            <Button
              size="sm"
              variant={selected === "all" ? "default" : "outline"}
              className="self-start"
              disabled={loading}
              onClick={() => {
                setSelected("all");
                void runSearch(() => searchGamesOfSuggested(game, mapId));
              }}
            >
              {t("searchAll")}
            </Button>
          )}

          <div className="flex flex-col gap-3 rounded-xl border p-3">
            <AdminField label={t("otherPlayer")} htmlFor="game-search-person">
              <PersonPicker
                value={person}
                onChange={(next) => {
                  setPerson(next);
                  if (next) searchPerson(next.id);
                }}
                placeholder={t("personPlaceholder")}
                searchPlaceholder={t("personSearchPlaceholder")}
                noResultsLabel={t("personNoResults")}
                search={(query) => searchPeopleForMapFetch(game, mapId, query)}
              />
            </AdminField>
            <form
              className="flex flex-wrap items-start gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                setSelected("riotId");
                void runSearch(() => searchGamesOfRiotId(game, mapId, { gameName, tagLine }));
              }}
            >
              <div className="min-w-40 flex-1">
                <AdminField label={t("gameName")} htmlFor="game-search-name" required error={fieldError("gameName")}>
                  <Input
                    id="game-search-name"
                    value={gameName}
                    maxLength={16}
                    onChange={(e) => setGameName(e.target.value)}
                    aria-invalid={!!fieldErrors.gameName}
                  />
                </AdminField>
              </div>
              <div className="w-28">
                <AdminField label={t("tagLine")} htmlFor="game-search-tag" required error={fieldError("tagLine")}>
                  <Input id="game-search-tag" value={tagLine} maxLength={6} onChange={(e) => setTagLine(e.target.value)} aria-invalid={!!fieldErrors.tagLine} />
                </AdminField>
              </div>
              <Button type="submit" variant="outline" className="mt-5.5" disabled={loading}>
                {t("search")}
              </Button>
            </form>
          </div>

          {error && (
            <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              {error}
            </p>
          )}

          {warnings.map((warning) => (
            <p key={warning} role="status" className="rounded-xl border border-warning/40 bg-warning/5 p-3 text-sm text-warning">
              {warning}
            </p>
          ))}

          {sections.map(
            (section) =>
              section.games.length > 0 && (
                <section key={section.key} className="flex flex-col gap-2">
                  <h3 className="text-sm font-semibold">{t(section.key)}</h3>
                  <ul className="flex flex-col gap-2">
                    {section.games.map((preview) => (
                      <GameCard
                        key={preview.matchId}
                        preview={preview}
                        sides={sides}
                        expanded={expanded === preview.matchId}
                        onToggle={() => setExpanded((current) => (current === preview.matchId ? null : preview.matchId))}
                        onUse={() => {
                          onSelect(preview.matchId);
                          onOpenChange(false);
                        }}
                      />
                    ))}
                  </ul>
                </section>
              ),
          )}
          {unreadable > 0 && <p className="text-sm text-muted-foreground">{t("unreadable", { count: unreadable })}</p>}
          {found && found.length === 0 && <p className="text-sm text-muted-foreground">{t("noGames")}</p>}
          {!loading && !error && found && found.length > 0 && previews.length === 0 && <p className="text-sm text-muted-foreground">{t("noGamesOnMap")}</p>}
          {loading && (
            <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Spinner />
              {t("loading")}
            </p>
          )}
          {!loading && found && shownCount < found.length && (
            <Button variant="outline" size="sm" className="self-center" onClick={loadMore}>
              {t("loadMore")}
            </Button>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
