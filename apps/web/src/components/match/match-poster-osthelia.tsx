/**
 * GC-Stats - match-poster-osthelia
 *
 * "Osthelia" design of the match image: the end of map scoreboard of Osthelia Widgets (header with
 * both teams, the MVP of each team, then the other players over the map art). Fixed 1287 x 731
 * canvas sized in px so the capture is stable, no animation. Always dark.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, type CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { forfeitLabel } from "@/lib/match-score-format";
import { cdnUrl } from "@/lib/cdn";
import { defaultTeamLogos, defaultTournamentLogo } from "@/lib/default-logos";
import { useGame } from "@/lib/use-game";
import { agentIconUrl, agentSlug } from "@/lib/valorant-agents";
import { mapSplashHdUrl } from "@/lib/valorant-maps";
import type { MatchMapPlayerRow, MatchSide } from "@/lib/match-page-data";

export const OSTHELIA_POSTER_WIDTH = 1287;

const ROWS = 4;
const GOLD = "#e8b12c";
// Dark theme surfaces of GC Stats (themes/dark.css: --gcs-surface-3, --gcs-surface-2, --gcs-surface, --gcs-bg).
const DARK = "#171717";
const PANEL = "#111111";
const CENTER = "#161616";
const RADIUS = 9;
export const OSTHELIA_CANVAS = "#0e0e0e";
const CANVAS = OSTHELIA_CANVAS;

type Side = "a" | "b";

/** Storage bucket logos go through the same origin relay so the capture can read their pixels. */
function assetSrc(url: string): string {
  return /^https?:\/\//i.test(url) ? `/api/poster-asset?u=${encodeURIComponent(url)}` : url;
}

function Logo({ url, fallback, className, style }: { url: string | null; fallback: string; className?: string; style: CSSProperties }) {
  const [failed, setFailed] = useState(false);
  const src = failed || !url ? fallback : assetSrc(url);
  return <img src={src} alt="" className={className} style={style} onError={() => setFailed(true)} />;
}

function agentOf(p: MatchMapPlayerRow): string | null {
  return p.agentName ?? p.agents[0] ?? null;
}

/** The players of a team by ACS (then kills): the MVP, then the rows under it. */
function lineup(players: MatchMapPlayerRow[]): { mvp: MatchMapPlayerRow | null; rest: (MatchMapPlayerRow | null)[] } {
  const [mvp = null, ...others] = [...players].sort((a, b) => b.acs - a.acs || b.kills - a.kills);
  return { mvp, rest: Array.from({ length: ROWS }, (_, i) => others[i] ?? null) };
}

function Art({ src, style, fallback = null }: { src: string | null; style: CSSProperties; fallback?: React.ReactNode }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!src || broken === src) return fallback;
  return <img src={src} alt="" style={style} onError={() => setBroken(src)} />;
}

const ellipsis: CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };

function TeamHeader({
  side,
  team,
  score,
  won,
  forfeitWinnerId,
}: {
  side: Side;
  team: MatchSide;
  score: number | null;
  won: boolean;
  forfeitWinnerId: number | null;
}) {
  const t = useTranslations("matchPoster");
  const fallback = defaultTeamLogos(useGame()).dark;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: side === "b" ? "row-reverse" : "row",
        textAlign: side === "b" ? "right" : "left",
        alignItems: "center",
        gap: 18,
        minWidth: 0,
        padding: "0 18px",
        background: DARK,
        borderBottom: `6px solid ${GOLD}`,
      }}
    >
      <Logo url={team.logoUrl} fallback={fallback} className="flex-none object-contain" style={{ width: 90, height: 90 }} />
      <div style={{ display: "flex", flex: 1, flexDirection: "column", minWidth: 0 }}>
        <span style={{ ...ellipsis, fontSize: 32 }}>{team.shortName ?? team.displayName}</span>
        <span style={{ ...ellipsis, fontSize: 21 }}>{t(won ? "win" : "loss")}</span>
      </div>
      <span style={{ flex: "none", fontSize: 80, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>
        {forfeitLabel(team.entrantId, forfeitWinnerId) ?? (score != null && score >= 0 ? score : "-")}
      </span>
    </div>
  );
}

function Mvp({ player, side }: { player: MatchMapPlayerRow | null; side: Side }) {
  const t = useTranslations("matchPage");
  const b = side === "b";
  if (!player) return <div style={{ background: DARK, borderBottom: `5px solid ${GOLD}` }} />;
  const agent = agentOf(player);
  const shadow = "0 0 10px rgba(0,0,0,0.9)";
  const portrait: CSSProperties = { position: "absolute", top: -55, height: 540, width: "auto", ...(b ? { right: -143 } : { left: -135 }) };
  return (
    <div style={{ position: "relative", overflow: "hidden", background: DARK, borderBottom: `5px solid ${GOLD}` }}>
      {agent && <Art src={cdnUrl(`valorant/agents/artwork/${agentSlug(agent)}.webp`)} style={portrait} />}
      <span
        style={{
          position: "absolute",
          top: 0,
          ...(b ? { right: 0, borderRadius: `0 0 0 ${RADIUS}px` } : { left: 0, borderRadius: `0 0 ${RADIUS}px 0` }),
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          minWidth: 90,
          height: 40,
          background: GOLD,
          fontSize: 21,
        }}
      >
        {t("mvp")}
      </span>
      <div
        style={{
          position: "absolute",
          bottom: 14,
          ...(b ? { right: 14, alignItems: "flex-end" } : { left: 14 }),
          display: "flex",
          flexDirection: "column",
          maxWidth: 320,
          textShadow: shadow,
        }}
      >
        <span style={{ ...ellipsis, maxWidth: "100%", fontSize: 20 }}>{agent ?? "-"}</span>
        <span style={{ ...ellipsis, maxWidth: "100%", fontSize: 30 }}>{player.handle}</span>
      </div>
      <div
        style={{
          position: "absolute",
          top: 42,
          ...(b ? { left: 15, justifyItems: "start" } : { right: 15, justifyItems: "end" }),
          display: "grid",
          gridTemplateRows: "repeat(3, 49px)",
          alignItems: "center",
          fontSize: 32,
          fontVariantNumeric: "tabular-nums",
          textShadow: shadow,
        }}
      >
        <span style={{ fontSize: 36 }}>
          {player.kills}/{player.deaths}
        </span>
        <span>{player.acs}</span>
        <span>{player.firstKills}</span>
      </div>
    </div>
  );
}

function PlayerCell({ player, side }: { player: MatchMapPlayerRow | null; side: Side }) {
  const b = side === "b";
  if (!player) return <div style={{ background: DARK }} />;
  const agent = agentOf(player);
  const icon = { flex: "none", alignSelf: "stretch", width: 84, height: "100%", objectFit: "cover", transform: b ? "scaleX(-1)" : undefined } as CSSProperties;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: b ? "row-reverse" : "row",
        alignItems: "center",
        gap: 9,
        minWidth: 0,
        minHeight: 0,
        padding: b ? "0 0 0 15px" : "0 15px 0 0",
        background: DARK,
      }}
    >
      <Art
        src={agent ? agentIconUrl(agent) : null}
        style={icon}
        fallback={
          <span
            style={{
              ...icon,
              transform: undefined,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "#1c1c1c",
              color: "#a8a29c",
              fontSize: 24,
            }}
          >
            {(agent ?? player.handle).slice(0, 2)}
          </span>
        }
      />
      <div style={{ display: "flex", flex: 1, flexDirection: "column", gap: 4, minWidth: 0, fontSize: 15, alignItems: b ? "flex-end" : undefined }}>
        <span style={{ ...ellipsis, maxWidth: "100%", fontSize: 13 }}>{agent ?? "-"}</span>
        <span style={{ ...ellipsis, maxWidth: "100%" }}>{player.handle}</span>
      </div>
      <div
        style={{
          display: "flex",
          flex: "none",
          flexDirection: "column",
          alignItems: b ? "flex-start" : "flex-end",
          gap: 4,
          fontSize: 20,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <span>
          {player.kills}/{player.deaths}
        </span>
        <span>{player.acs}</span>
      </div>
    </div>
  );
}

/** Art of every played map side by side, separated by a straight gold line. */
function SideBySideMaps({ names }: { names: string[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "row", gap: 2, minWidth: 0, minHeight: 0, background: GOLD }}>
      {names.map((name, i) => (
        <div key={`${name}-${i}`} style={{ flex: 1, minWidth: 0, overflow: "hidden", background: PANEL }}>
          <Art src={mapSplashHdUrl(name)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>
      ))}
    </div>
  );
}

function MapTag({ name, height, fontSize, minWidth }: { name: string; height: number; fontSize: number; minWidth: number }) {
  return (
    <span
      style={{
        position: "absolute",
        bottom: 0,
        left: 0,
        maxWidth: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        minWidth,
        height,
        padding: "0 12px",
        borderRadius: `0 ${RADIUS}px 0 0`,
        background: GOLD,
        fontSize,
      }}
    >
      <span style={ellipsis}>{name}</span>
    </span>
  );
}

export function MatchPosterOsthelia({
  a,
  b,
  scoreA,
  scoreB,
  forfeitWinnerId,
  playersA,
  playersB,
  mapName,
  playedMapNames,
  tournamentLogoUrl,
}: {
  a: MatchSide;
  b: MatchSide;
  scoreA: number | null;
  scoreB: number | null;
  /** Winner of a match whose games were all forfeited, null when the image shows a single map. */
  forfeitWinnerId: number | null;
  playersA: MatchMapPlayerRow[];
  playersB: MatchMapPlayerRow[];
  /** Null when the image covers every map: the map panel then stacks the art of each played map. */
  mapName: string | null;
  /** Played maps, in order (used when `mapName` is null). */
  playedMapNames: string[];
  tournamentLogoUrl: string | null;
}) {
  const t = useTranslations("matchPoster");
  const tMatch = useTranslations("matchPage");
  const game = useGame();
  const lineA = lineup(playersA);
  const lineB = lineup(playersB);
  const wonA = (scoreA ?? 0) > (scoreB ?? 0);
  const wonB = (scoreB ?? 0) > (scoreA ?? 0);
  const splash = mapName ? mapSplashHdUrl(mapName) : null;
  const tournamentLogo = (style: CSSProperties) => (
    <Logo url={tournamentLogoUrl} fallback={defaultTournamentLogo(game)} className="object-contain" style={style} />
  );
  const label = (text: string) => <span style={ellipsis}>{text}</span>;
  const columns = "518fr 252fr 517fr";

  return (
    <div
      data-site-theme="dark"
      style={{
        width: OSTHELIA_POSTER_WIDTH,
        height: 731,
        overflow: "hidden",
        background: CANVAS,
        color: "#fff",
        fontWeight: 700,
        lineHeight: 1.15,
        textTransform: "uppercase",
        fontFamily: '"Instrument Sans", system-ui, sans-serif',
      }}
    >
      <header style={{ display: "grid", gridTemplateColumns: columns, height: 159 }}>
        <TeamHeader side="a" team={a} score={scoreA} won={wonA} forfeitWinnerId={forfeitWinnerId} />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", background: CENTER }}>{tournamentLogo({ width: 150, height: 112 })}</div>
        <TeamHeader side="b" team={b} score={scoreB} won={wonB} forfeitWinnerId={forfeitWinnerId} />
      </header>

      <section style={{ display: "grid", gridTemplateColumns: columns, height: 233 }}>
        <Mvp player={lineA.mvp} side="a" />
        <div
          style={{
            display: "grid",
            gridTemplateRows: "repeat(3, 49px)",
            alignContent: "start",
            alignItems: "center",
            justifyItems: "center",
            paddingTop: 42,
            background: PANEL,
            fontSize: 21,
          }}
        >
          {label("K/D")}
          {label(tMatch("colAcs"))}
          {label(t("firstKills"))}
        </div>
        <Mvp player={lineB.mvp} side="b" />
      </section>

      <section style={{ display: "grid", gridTemplateColumns: "206fr 876fr 205fr", height: 339 }}>
        {mapName || playedMapNames.length === 0 ? (
          <div style={{ position: "relative", overflow: "hidden", background: PANEL }}>
            <Art src={splash} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            <MapTag name={mapName ?? tMatch("allMaps")} height={38} fontSize={21} minWidth={160} />
          </div>
        ) : (
          <SideBySideMaps names={playedMapNames} />
        )}
        <ol style={{ display: "grid", gridTemplateRows: `repeat(${ROWS}, 1fr)`, minWidth: 0, minHeight: 0, margin: 0, padding: 0, listStyle: "none" }}>
          {lineA.rest.map((player, i) => (
            <li key={i} style={{ display: "grid", gridTemplateColumns: "312fr 252fr 312fr", minHeight: 0, borderTop: i > 0 ? `2px solid ${GOLD}` : undefined }}>
              <PlayerCell player={player} side="a" />
              <div
                style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, background: PANEL, fontSize: 15 }}
              >
                {label("K/D")}
                {label(tMatch("colAcs"))}
              </div>
              <PlayerCell player={lineB.rest[i] ?? null} side="b" />
            </li>
          ))}
        </ol>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", background: PANEL }}>{tournamentLogo({ width: 140, height: 150 })}</div>
      </section>
    </div>
  );
}
