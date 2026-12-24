import { describe, expect, it } from "vitest";
import { isLegacyEntityPath, withGame } from "./game-href";
import { ADMIN_GAME_ITEMS } from "@/lib/admin-nav-items";

describe("isLegacyEntityPath", () => {
  it.each([
    "/team/3",
    "/player/6/handle/stats",
    "/match/12",
    "/tournaments/123/vct-masters",
    "/points/3/game-changers-2026-emea-points",
    "/news/some-slug",
    "/news/publisher/some-slug",
    "/organization/2/gc-stats",
    "/widget",
    "/admin/teams/3",
    "/admin/tournaments/4/matches",
    "/dashboard/2/news/9",
    "/dashboard/author/9",
    "/dashboard/authors/3/9",
  ])("sends %s to the default game", (path) => {
    expect(isLegacyEntityPath(path)).toBe(true);
  });

  it.each([
    "/search",
    "/team",
    "/match",
    "/news",
    "/tournaments",
    "/points",
    "/user/someone/news",
    "/admin",
    "/admin/players",
    "/admin/players/duplicates",
    "/dashboard/2/news",
    "/dashboard/2/news/new",
    "/dashboard/author",
    "/dashboard/authors/3",
  ])("leaves %s to the preferred game", (path) => {
    expect(isLegacyEntityPath(path)).toBe(false);
  });
});

describe("withGame", () => {
  it.each(ADMIN_GAME_ITEMS.map((item) => item.href))("puts the game in the admin section %s", (href) => {
    expect(withGame(href, "valorant")).toBe(href.replace("/admin/", "/admin/valorant/"));
  });

  it.each([
    ["/forum", "/lol/forum"],
    ["/forum?tab=latest", "/lol/forum?tab=latest"],
    ["/forum/general/create", "/lol/forum/general/create"],
    ["/opendata", "/lol/opendata"],
    ["/opendata/teams", "/lol/opendata/teams"],
  ])("completes %s with the game", (path, expected) => {
    expect(withGame(path, "lol")).toBe(expected);
  });

  // /calendar is the calendar of every game, thread ids and the rules do not belong to a game.
  it.each(["/calendar", "/calendar?view=week", "/forum/rules", "/forum/threads/3", "/lol/forum", "/forum-something"])("leaves %s as is", (path) => {
    expect(withGame(path, "lol")).toBe(path);
  });
});
