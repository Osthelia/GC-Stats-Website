/**
 * GC-Stats - riot-relay-client.test
 *
 * Which relay routes the Valorant client calls, and what it keeps of the answers.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getMatch, getMatchlist } from "./riot-relay-client";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubEnv("RIOT_RELAY_URL", "http://relay");
  vi.stubEnv("RIOT_RELAY_TOKEN", "token");
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

const calledUrls = () => fetchMock.mock.calls.map((call) => call[0]);
const notFound = () => new Response('{"status":{}}', { status: 404 });

describe("getMatch", () => {
  it("tries the region before esports", async () => {
    fetchMock.mockResolvedValueOnce(notFound()).mockResolvedValueOnce(Response.json({}));
    const result = await getMatch("eu", "abc");
    expect(result).toMatchObject({ ok: true, servedByRegion: "esports" });
    expect(calledUrls()).toEqual(["http://relay/match/eu/abc", "http://relay/match/esports/abc"]);
  });

  it("tries esports first when asked", async () => {
    fetchMock.mockResolvedValueOnce(notFound()).mockResolvedValueOnce(Response.json({}));
    const result = await getMatch("eu", "abc", { esportsFirst: true });
    expect(result).toMatchObject({ ok: true, servedByRegion: "eu" });
    expect(calledUrls()).toEqual(["http://relay/match/esports/abc", "http://relay/match/eu/abc"]);
  });

  it("calls an esports tournament once", async () => {
    fetchMock.mockResolvedValueOnce(notFound());
    await getMatch("esports", "abc", { esportsFirst: true });
    expect(calledUrls()).toEqual(["http://relay/match/esports/abc"]);
  });
});

describe("getMatchlist", () => {
  it("keeps the custom games only, newest first, and the reach of the whole history", async () => {
    const history = [
      { matchId: "old", gameStartTimeMillis: 1, queueId: "" },
      { matchId: "ranked", gameStartTimeMillis: 0, queueId: "competitive" },
      { matchId: "new", gameStartTimeMillis: 3, queueId: "" },
    ];
    fetchMock.mockResolvedValueOnce(Response.json({ puuid: "p", history }));
    const result = await getMatchlist("eu", "p");
    expect(result.ok && result.data.games.map((entry) => entry.matchId)).toEqual(["new", "old"]);
    expect(result.ok && result.data.oldestAt).toBe(0);
    expect(calledUrls()).toEqual(["http://relay/val/matches/eu/by-puuid/p"]);
  });
});
