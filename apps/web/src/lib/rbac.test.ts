import { beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.fn();
const rows = vi.fn();

vi.mock("@/lib/session", () => ({ getSession: () => getSession() }));
vi.mock("@/i18n/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@gc-stats/db/client", () => ({
  db: { select: () => ({ from: () => ({ innerJoin: () => ({ leftJoin: () => ({ leftJoin: () => ({ where: () => rows() }) }) }) }) }) },
}));

import { canViewGame, getGlobalAccess, hasAccess, isGamePreview } from "./rbac";

const adminRows = (...games: string[]) => games.map((game) => ({ isSuperAdmin: false, permissionName: `admin.access.${game}` }));

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("PUBLIC_GAMES", "valorant");
  getSession.mockReset();
  rows.mockReset();
});

describe("canViewGame", () => {
  it("lets everyone see a public game without asking for the session", async () => {
    expect(await canViewGame("valorant")).toBe(true);
    expect(getSession).not.toHaveBeenCalled();
  });

  it("hides a hidden game from a signed-out visitor", async () => {
    getSession.mockResolvedValue(null);
    expect(await canViewGame("lol")).toBe(false);
  });

  it("hides a hidden game from a user without admin access", async () => {
    getSession.mockResolvedValue({ user: { id: "u1" } });
    rows.mockResolvedValue([]);
    expect(await canViewGame("lol")).toBe(false);
  });

  it("shows a hidden game to an admin of that game", async () => {
    getSession.mockResolvedValue({ user: { id: "u2" } });
    rows.mockResolvedValue(adminRows("lol"));
    expect(await canViewGame("lol")).toBe(true);
  });

  it("shows a hidden game to a global admin", async () => {
    getSession.mockResolvedValue({ user: { id: "u3" } });
    rows.mockResolvedValue(adminRows("valorant", "lol"));
    expect(await canViewGame("lol")).toBe(true);
  });

  it("shows a hidden game to a super admin", async () => {
    getSession.mockResolvedValue({ user: { id: "u4" } });
    rows.mockResolvedValue([{ isSuperAdmin: true, permissionName: null }]);
    expect(await canViewGame("lol")).toBe(true);
  });

  it("hides a hidden game from a Valorant-only admin", async () => {
    getSession.mockResolvedValue({ user: { id: "u7" } });
    rows.mockResolvedValue(adminRows("valorant"));
    expect(await canViewGame("lol")).toBe(false);
  });

  it("hides a hidden game from a role with other permissions only", async () => {
    getSession.mockResolvedValue({ user: { id: "u6" } });
    rows.mockResolvedValue([{ isSuperAdmin: false, permissionName: "tournaments.manage" }]);
    expect(await canViewGame("lol")).toBe(false);
  });
});

describe("isGamePreview", () => {
  it("is false for a public game", async () => {
    expect(await isGamePreview("valorant")).toBe(false);
  });

  it("is true for a hidden game an admin may open", async () => {
    getSession.mockResolvedValue({ user: { id: "u5" } });
    rows.mockResolvedValue(adminRows("lol"));
    expect(await isGamePreview("lol")).toBe(true);
  });
});

describe("getGlobalAccess with per game permissions", () => {
  const row = (permissionName: string) => ({ isSuperAdmin: false, permissionName });

  it("grants a permission for the games it is held for", async () => {
    rows.mockResolvedValue([row("admin.access.lol"), row("teams.create.lol"), row("users.view")]);
    const lol = await getGlobalAccess("u9", "lol");
    expect(hasAccess(lol, "teams.create")).toBe(true);
    expect(hasAccess(lol, "users.view")).toBe(true);
    const valorant = await getGlobalAccess("u10", "valorant");
    expect(hasAccess(valorant, "teams.create")).toBe(false);
    expect(hasAccess(valorant, "admin.access")).toBe(true);
    expect(valorant.isGameAdmin).toBe(false);
  });

  it("needs every game without one", async () => {
    rows.mockResolvedValue([row("teams.create.lol")]);
    expect(hasAccess(await getGlobalAccess("u11"), "teams.create")).toBe(false);
    rows.mockResolvedValue([row("teams.create.lol"), row("teams.create.valorant")]);
    expect(hasAccess(await getGlobalAccess("u12"), "teams.create")).toBe(true);
  });
});
