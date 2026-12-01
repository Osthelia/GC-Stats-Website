import { describe, expect, it, vi } from "vitest";

vi.mock("../v1/handler", () => ({
  ApiV1Error: class ApiV1Error extends Error {
    constructor(
      public status: number,
      message: string,
    ) {
      super(message);
    }
  },
}));

import {
  parseMatchesFilter,
  parseNewsFilter,
  parsePaginationFilter,
  parsePlayersListFilter,
  parseSearchFilter,
  parseTeamMapsFilter,
  parseTeamMatchesFilter,
  parseTeamsListFilter,
  parseTournamentMapsFilter,
  parseTournamentMatchesFilter,
  parseTournamentStatsFilter,
  parseTournamentsListFilter,
  parseVodsFilter,
} from "./params";

const qs = (query: string) => new URLSearchParams(query);
const bad = expect.objectContaining({ status: 400 });

describe("parsePaginationFilter", () => {
  it("defaults to page 1 of 20", () => {
    expect(parsePaginationFilter(qs(""))).toEqual({ page: 1, perPage: 20 });
  });

  it("caps per_page", () => {
    expect(parsePaginationFilter(qs("page=2&per_page=999"))).toEqual({ page: 2, perPage: 50 });
  });
});

describe("tournament filters", () => {
  it("parseTournamentMatchesFilter reads scope, status and pagination", () => {
    expect(parseTournamentMatchesFilter(qs("team_id=3&phase_id=4&round_name=%20Final%20&status=completed&page=2"))).toMatchObject({
      teamId: 3,
      stageId: 4,
      roundName: "Final",
      status: "completed",
      page: 2,
      perPage: 20,
    });
  });

  it("parseTournamentMatchesFilter rejects an unknown status", () => {
    expect(() => parseTournamentMatchesFilter(qs("status=weird"))).toThrow(bad);
  });

  it("parseTournamentMapsFilter has no pagination", () => {
    expect(parseTournamentMapsFilter(qs("team_id=3"))).not.toHaveProperty("page");
  });

  it("parseTournamentStatsFilter upper cases the nationality and validates the role", () => {
    expect(parseTournamentStatsFilter(qs("nationality=fr&role=coach"))).toMatchObject({ nationality: "FR", role: "coach" });
    expect(() => parseTournamentStatsFilter(qs("role=king"))).toThrow(bad);
  });
});

describe("team filters", () => {
  it("parseTeamMatchesFilter reads opponent and round", () => {
    expect(parseTeamMatchesFilter(qs("opponent_id=9&round_name=Semi"))).toMatchObject({ opponentId: 9, roundName: "Semi" });
    expect(() => parseTeamMatchesFilter(qs("status=x"))).toThrow(bad);
  });

  it("parseTeamMapsFilter reads stage and round", () => {
    expect(parseTeamMapsFilter(qs("phase_id=2&round_name=R1"))).toMatchObject({ stageId: 2, roundName: "R1" });
  });
});

describe("global listings", () => {
  it("parseVodsFilter maps every snake_case param", () => {
    expect(parseVodsFilter(qs("tournament_id=1&team_id=2&organization_id=3&match_id=4&language_code=fr"))).toMatchObject({
      tournamentId: 1,
      teamId: 2,
      organizationId: 3,
      matchId: 4,
      languageCode: "fr",
    });
  });

  it("parseNewsFilter maps entity filters", () => {
    expect(parseNewsFilter(qs("person_id=5&lang=en"))).toMatchObject({ personId: 5, lang: "en" });
  });

  it("parseMatchesFilter validates the status", () => {
    expect(parseMatchesFilter(qs("status=pending")).status).toBe("pending");
    expect(() => parseMatchesFilter(qs("status=x"))).toThrow(bad);
  });

  it("parseTeamsListFilter parses booleans and direction", () => {
    expect(parseTeamsListFilter(qs("is_active=true&direction=desc&country_code=fr"))).toMatchObject({ isActive: true, direction: "desc", countryCode: "FR" });
    expect(parseTeamsListFilter(qs("")).direction).toBe("asc");
    expect(() => parseTeamsListFilter(qs("is_active=yes"))).toThrow(bad);
    expect(() => parseTeamsListFilter(qs("direction=up"))).toThrow(bad);
  });

  it("parsePlayersListFilter reads the handle", () => {
    expect(parsePlayersListFilter(qs("handle=%20abc%20")).handle).toBe("abc");
  });
});

describe("parseTournamentsListFilter", () => {
  it("sorts by date descending by default", () => {
    expect(parseTournamentsListFilter(qs(""))).toMatchObject({ sort: "date", direction: "desc" });
  });

  it("sorts by name ascending by default", () => {
    expect(parseTournamentsListFilter(qs("sort=name"))).toMatchObject({ sort: "name", direction: "asc" });
  });

  it("honors an explicit direction", () => {
    expect(parseTournamentsListFilter(qs("sort=name&direction=desc")).direction).toBe("desc");
  });

  it("rejects invalid sort or direction", () => {
    expect(() => parseTournamentsListFilter(qs("sort=x"))).toThrow(bad);
    expect(() => parseTournamentsListFilter(qs("direction=x"))).toThrow(bad);
  });

  it("parses year and active", () => {
    expect(parseTournamentsListFilter(qs("year=2026&active=false"))).toMatchObject({ year: 2026, active: false });
  });
});

describe("parseSearchFilter", () => {
  it("requires at least 2 characters", () => {
    expect(() => parseSearchFilter(qs("q=a"))).toThrow(bad);
    expect(() => parseSearchFilter(qs(""))).toThrow(bad);
  });

  it("defaults and caps the limit", () => {
    expect(parseSearchFilter(qs("q=ab")).limit).toBe(5);
    expect(parseSearchFilter(qs("q=ab&limit=100")).limit).toBe(20);
  });
});
