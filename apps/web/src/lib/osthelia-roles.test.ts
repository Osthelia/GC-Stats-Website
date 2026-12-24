import { afterEach, describe, expect, it, vi } from "vitest";

const ofUser = vi.hoisted(() => vi.fn());
const byIds = vi.hoisted(() => vi.fn());
vi.mock("@gc-stats/db/client", async () => ({ adminDb: (await import("./fake-db.test-helper")).fake.db }));
vi.mock("@/lib/osthelia", () => ({ ostheliaServer: { groups: { ofUser }, profiles: { byIds } } }));
vi.mock("@/lib/account-activity-log", () => ({ logAccountActivity: vi.fn() }));
vi.mock("@/lib/osthelia-user-mirror", () => ({ mirrorOstheliaUser: vi.fn() }));

async function load(slug?: string) {
  vi.resetModules();
  if (slug) vi.stubEnv("OSTHELIA_ID_SITE_SLUG", slug);
  return import("./osthelia-roles");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("role groups", () => {
  it("are those of gc-stats by default", async () => {
    expect((await load()).GROUP_PREFIX).toBe("gc-stats:");
  });

  it("are those of the configured site", async () => {
    const { GROUP_PREFIX, syncOstheliaRoles } = await load("gc-stats-staging");
    expect(GROUP_PREFIX).toBe("gc-stats-staging:");

    // An unknown user with no group of this site is not looked up.
    ofUser.mockResolvedValue({ groups: ["gc-stats:president"] });
    await syncOstheliaRoles("someone");
    expect(byIds).not.toHaveBeenCalled();
  });
});
