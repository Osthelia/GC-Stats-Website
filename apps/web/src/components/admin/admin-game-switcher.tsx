/**
 * GC-Stats - admin-game-switcher
 *
 * Valorant / League of Legends switch of the admin dashboard (/admin/{game}).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { GAME_INFO, type GameSlug } from "@gc-stats/db/game";
import { AdminLinkTabs } from "@/components/admin/admin-link-tabs";
import { GameMark } from "@/components/game-switch-tabs";
import { useRouteGame } from "@/lib/use-game";

// Brand color of the mark of the selected game.
export const GAME_COLOR: Record<GameSlug, string> = {
  valorant: "[&_svg]:text-[#ff4655]",
  lol: "[&_svg]:text-[#c8aa6e]",
};

/**
 * `games` are the games the viewer can administer
 * `publicGames` are the games visitors can see.
 */
export function AdminGameSwitcher({ games, publicGames }: { games: readonly GameSlug[]; publicGames: readonly GameSlug[] }) {
  const t = useTranslations("game");
  const current = useRouteGame();

  if (games.length < 2) return null;
  return (
    <AdminLinkTabs
      label={t("switcherLabel")}
      tabs={games.map((game) => ({
        key: game,
        href: `/admin/${game}`,
        label: GAME_INFO[game].shortName,
        active: game === current,
        icon: <GameMark game={game} />,
        activeClassName: GAME_COLOR[game],
        marker: publicGames.includes(game) ? undefined : t("notPublicBadge"),
        title: publicGames.includes(game) ? t(game) : `${t(game)}, ${t("notPublicBadge")}`,
      }))}
    />
  );
}
