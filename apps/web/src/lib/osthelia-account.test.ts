import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ set: vi.fn(), updateWhere: vi.fn(), deleted: vi.fn(), revokeOAuthTokens: vi.fn(), logAccountActivity: vi.fn() }));
vi.mock("@gc-stats/db/client", () => ({
  db: {
    update: () => ({ set: (values: unknown) => (calls.set(values), { where: (condition: unknown) => calls.updateWhere(condition) }) }),
    delete: () => ({ where: () => ({ returning: () => calls.deleted() }) }),
  },
}));
vi.mock("@/lib/oauth/revoke-tokens", () => ({ revokeOAuthTokens: calls.revokeOAuthTokens }));
vi.mock("@/lib/account-activity-log", () => ({ logAccountActivity: calls.logAccountActivity }));

import { deleteSiteUser, revokeSiteSessions } from "./osthelia-account";

const userId = "7d2b3f0e-0000-4000-8000-000000000001";

beforeEach(() => vi.clearAllMocks());

describe("revokeSiteSessions", () => {
  it("invalidates the old Auth.js sessions and revokes the user's OAuth tokens", async () => {
    await revokeSiteSessions(userId);
    expect(calls.set).toHaveBeenCalledWith({ sessionsInvalidatedAt: expect.any(Date) });
    expect(calls.updateWhere).toHaveBeenCalledOnce();
    expect(calls.revokeOAuthTokens).toHaveBeenCalledWith({ userId });
  });
});

describe("deleteSiteUser", () => {
  it("deletes the row and logs the deletion", async () => {
    calls.deleted.mockResolvedValueOnce([{ id: userId }]);
    await deleteSiteUser(userId);
    expect(calls.logAccountActivity).toHaveBeenCalledWith(expect.objectContaining({ userId, actorUserId: null, event: "deleted" }));
  });

  it("logs nothing for a user the site never had, or already deleted", async () => {
    calls.deleted.mockResolvedValueOnce([]);
    await deleteSiteUser(userId);
    expect(calls.logAccountActivity).not.toHaveBeenCalled();
  });
});
