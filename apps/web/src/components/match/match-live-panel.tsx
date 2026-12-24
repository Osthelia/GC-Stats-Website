/**
 * GC-Stats - match-live-panel
 *
 * Live score and scoreboard of a match in progress, read from /api/[game]/match-live every few seconds while the tab is
 * visible. Refreshes the page once the match is no longer live, so the final result shows.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { gameHasMaps } from "@gc-stats/db/game";
import { AgentIcon } from "@/components/match/agent-icon";
import { useRouter } from "@/i18n/navigation";
import type { LiveGameTeam, LiveSeries } from "@/lib/grid/series-state";
import { useGame } from "@/lib/use-game";
import { VALORANT_AGENTS } from "@/lib/valorant-agents";

const POLL_MS = 7000;
/** Past this age, the data is said to be delayed. */
const STALE_MS = 60_000;
/** After this many answers without data, it is said to be unavailable. Polling goes on. */
const MAX_EMPTY_POLLS = 5;

type LiveResponse = { live: false } | { live: true; series: LiveSeries | null; ageMs: number | null };

export function MatchLivePanel({ matchId }: { matchId: number }) {
  const t = useTranslations("matchPage.liveData");
  const game = useGame();
  const router = useRouter();
  const [series, setSeries] = useState<LiveSeries | null>(null);
  const [stale, setStale] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let emptyPolls = 0;

    async function poll() {
      try {
        if (document.visibilityState === "visible") {
          const response = await fetch(`/api/${game}/match-live/${matchId}`, { signal: controller.signal, cache: "no-store" });
          if (!response.ok) throw new Error(String(response.status));
          const data = (await response.json()) as LiveResponse;
          if (!data.live) {
            router.refresh();
            return;
          }
          if (data.series) setSeries(data.series);
          emptyPolls = data.series ? 0 : emptyPolls + 1;
          setUnavailable(emptyPolls >= MAX_EMPTY_POLLS);
          setStale(data.ageMs !== null && data.ageMs > STALE_MS);
        }
      } catch {
        if (controller.signal.aborted) return;
        setStale(true);
        setUnavailable(++emptyPolls >= MAX_EMPTY_POLLS);
      }
      timer = setTimeout(poll, POLL_MS);
    }

    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [game, matchId, router]);

  // The chosen game, else the one being played, else the last one started.
  const started = series?.games.filter((g) => g.started) ?? [];
  const current = started.find((g) => g.number === selected) ?? started.find((g) => !g.finished) ?? started.at(-1);
  const rounds = gameHasMaps(game);

  return (
    <section className="rounded-2xl border border-neutral-800 p-4 md:p-6" style={{ background: "var(--gcs-surface-3)" }} aria-live="polite">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-neutral-100">{t("title")}</h2>
        <span className="font-mono text-[10px] text-neutral-500">{stale ? t("delayed") : t("source")}</span>
      </div>

      {!series && unavailable ? (
        <p className="py-8 text-center text-sm text-neutral-500">{t("unavailable")}</p>
      ) : !series ? (
        <div className="flex items-center justify-center gap-3 py-8 text-sm text-neutral-500">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-neutral-700 border-t-neutral-300" />
          {t("loading")}
        </div>
      ) : !current ? (
        <p className="py-8 text-center text-sm text-neutral-500">{t("notStarted")}</p>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-2">
            {started.map((g) => (
              <button
                key={g.number}
                type="button"
                onClick={() => setSelected(g.number)}
                aria-pressed={g.number === current.number}
                className={`cursor-pointer rounded-lg border px-3 py-1.5 font-mono text-xs font-bold uppercase transition active:scale-95 ${
                  g.number === current.number
                    ? "border-neutral-300 bg-neutral-100 text-neutral-900"
                    : "border-neutral-800 text-neutral-400 hover:text-neutral-100"
                }`}
              >
                {g.map ?? t("game", { n: g.number })}
              </button>
            ))}
          </div>

          <div className="mb-4 flex items-center justify-center gap-4 font-mono">
            <span className="min-w-0 flex-1 truncate text-right text-sm font-bold text-neutral-200">{current.teams[0]?.name}</span>
            <span className="flex-none text-3xl font-black tabular-nums text-neutral-100">
              {(rounds ? current.teams[0]?.score : current.teams[0]?.kills) ?? 0}
              <span className="mx-2 text-neutral-700">-</span>
              {(rounds ? current.teams[1]?.score : current.teams[1]?.kills) ?? 0}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-bold text-neutral-200">{current.teams[1]?.name}</span>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {current.teams.map((team, index) => (
              <TeamTable key={index} team={team} showAgents={rounds} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function TeamTable({ team, showAgents }: { team: LiveGameTeam; showAgents: boolean }) {
  const t = useTranslations("matchPage.liveData");
  return (
    <div className="overflow-x-auto rounded-xl border border-neutral-800">
      <table className="w-full text-sm">
        <thead>
          <tr className="font-mono text-[10px] text-neutral-500 uppercase">
            <th className="px-3 py-2 text-left">{team.name}</th>
            <th className="px-2 py-2 text-right" title={t("kills")}>
              K
            </th>
            <th className="px-2 py-2 text-right" title={t("deaths")}>
              D
            </th>
            <th className="px-3 py-2 text-right" title={t("assists")}>
              A
            </th>
          </tr>
        </thead>
        <tbody>
          {team.players.map((player, index) => (
            <tr key={index} className="border-t border-neutral-800/70">
              <td className="px-3 py-1.5">
                <span className="flex items-center gap-2">
                  {showAgents && player.character && <AgentIcon agent={agentName(player.character)} />}
                  <span className="truncate font-bold text-neutral-200">{player.name}</span>
                  {!showAgents && player.character && <span className="truncate text-xs text-neutral-500">{player.character}</span>}
                </span>
              </td>
              <td className="px-2 py-1.5 text-right font-mono tabular-nums">{player.kills}</td>
              <td className="px-2 py-1.5 text-right font-mono tabular-nums">{player.deaths}</td>
              <td className="px-3 py-1.5 text-right font-mono tabular-nums">{player.assists}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** GRID writes agent names in lower case ("jett", "kay/o"), the site's icons use the official spelling. */
function agentName(character: string): string {
  return VALORANT_AGENTS.find((agent) => agent.toLowerCase() === character.toLowerCase()) ?? character;
}
