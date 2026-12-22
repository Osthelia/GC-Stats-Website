import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Organization, Profile } from "@osthelia/auth/server";

const secret = `whsec_${Buffer.from("test-signing-key-for-the-webhook").toString("base64")}`;
const updateProfileCopy = vi.hoisted(() => vi.fn());
vi.hoisted(() => {
  process.env.OSTHELIA_ID_WEBHOOK_SECRET = `whsec_${Buffer.from("test-signing-key-for-the-webhook").toString("base64")}`;
});
const syncOrganizationCopy = vi.hoisted(() => vi.fn());
const clearDeletedOrganization = vi.hoisted(() => vi.fn());
vi.mock("@/lib/osthelia-profile", () => ({ updateProfileCopy }));
const account = vi.hoisted(() => ({ deleteSiteUser: vi.fn(), revokeSiteSessions: vi.fn() }));
vi.mock("@/lib/osthelia-account", () => account);
vi.mock("@/lib/osthelia-organizations", () => ({ syncOrganizationCopy, clearDeletedOrganization }));

import { POST } from "./route";

const user: Profile = {
  id: "7d2b3f0e-0000-4000-8000-000000000001",
  email: "alice@example.com",
  email_verified: true,
  name: "Alice",
  username: "alice",
  picture: null,
  pronouns: "they/them",
  bio: null,
  socials: [],
  linked_accounts: [],
  organizations: [],
};

// A delivery the way Osthelia ID signs it: base64(HMAC-SHA256(key, `${id}.${timestamp}.${body}`)).
async function delivery(event: unknown, overrides: { id?: string; signWith?: string; timestamp?: number } = {}) {
  const id = overrides.id ?? crypto.randomUUID();
  const timestamp = String(overrides.timestamp ?? Math.floor(Date.now() / 1000));
  const body = JSON.stringify(event);
  const key = await crypto.subtle.importKey(
    "raw",
    Buffer.from((overrides.signWith ?? secret).slice("whsec_".length), "base64"),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = Buffer.from(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`))).toString("base64");
  return new Request("http://localhost/api/osthelia/webhook", {
    method: "POST",
    body,
    headers: { "webhook-id": id, "webhook-timestamp": timestamp, "webhook-signature": `v1,${signature}` },
  });
}

const organization: Organization = {
  id: "42",
  slug: "acme",
  name: "Acme",
  logo: null,
  bio: null,
  socials: [],
  country_code: null,
  secondary_country_code: null,
  members: [{ user_id: user.id, role: "owner" }],
};

beforeEach(() => {
  updateProfileCopy.mockReset();
  syncOrganizationCopy.mockReset();
  clearDeletedOrganization.mockReset();
  account.deleteSiteUser.mockReset();
  account.revokeSiteSessions.mockReset();
});

describe("POST /api/osthelia/webhook", () => {
  it("updates the profile copy on user.updated", async () => {
    const response = await POST(await delivery({ type: "user.updated", data: { user } }));
    expect(response.status).toBe(200);
    expect(updateProfileCopy).toHaveBeenCalledWith(user);
  });

  it("deletes the site's user on user.deleted", async () => {
    const response = await POST(await delivery({ type: "user.deleted", data: { user_id: user.id } }));
    expect(response.status).toBe(200);
    expect(account.deleteSiteUser).toHaveBeenCalledWith(user.id);
  });

  it("ends the site's own sessions and tokens on sessions.revoked", async () => {
    const response = await POST(await delivery({ type: "sessions.revoked", data: { user_id: user.id } }));
    expect(response.status).toBe(200);
    expect(account.revokeSiteSessions).toHaveBeenCalledWith(user.id);
  });

  it("acknowledges events it doesn't handle without touching the copy", async () => {
    const response = await POST(await delivery({ type: "account.linked", data: { user, account: { provider: "discord" } } }));
    expect(response.status).toBe(200);
    expect(updateProfileCopy).not.toHaveBeenCalled();
    expect(account.deleteSiteUser).not.toHaveBeenCalled();
    expect(account.revokeSiteSessions).not.toHaveBeenCalled();
  });

  it("refuses a delivery signed with another secret", async () => {
    const other = `whsec_${Buffer.from("another-key").toString("base64")}`;
    const response = await POST(await delivery({ type: "user.updated", data: { user } }, { signWith: other }));
    expect(response.status).toBe(401);
    expect(updateProfileCopy).not.toHaveBeenCalled();
  });

  it("refuses an old delivery", async () => {
    const response = await POST(await delivery({ type: "user.updated", data: { user } }, { timestamp: Math.floor(Date.now() / 1000) - 3600 }));
    expect(response.status).toBe(400);
    expect(updateProfileCopy).not.toHaveBeenCalled();
  });

  it("runs a repeated delivery once", async () => {
    const id = crypto.randomUUID();
    expect((await POST(await delivery({ type: "user.updated", data: { user } }, { id }))).status).toBe(200);
    expect((await POST(await delivery({ type: "user.updated", data: { user } }, { id }))).status).toBe(200);
    expect(updateProfileCopy).toHaveBeenCalledTimes(1);
  });

  it("answers 500 when the copy can't be written, so the delivery is retried", async () => {
    updateProfileCopy.mockRejectedValueOnce(new Error("db down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await POST(await delivery({ type: "user.updated", data: { user } }));
    expect(response.status).toBe(500);
  });

  it.each([
    ["organization.created", { organization }],
    ["organization.updated", { organization }],
    ["organization.member.added", { organization, user_id: user.id }],
    ["organization.member.removed", { organization, user_id: user.id }],
    ["organization.member.role_changed", { organization, user_id: user.id }],
  ])("refreshes the organization copy on %s, with when it happened", async (type, data) => {
    const occurredAt = "2026-12-22T10:00:00.123Z";
    const response = await POST(await delivery({ type, occurred_at: occurredAt, data }));
    expect(response.status).toBe(200);
    expect(syncOrganizationCopy).toHaveBeenCalledWith(organization, occurredAt);
  });

  it("applies an organization snapshot that doesn't say when it happened", async () => {
    const response = await POST(await delivery({ type: "organization.updated", data: { organization } }));
    expect(response.status).toBe(200);
    expect(syncOrganizationCopy).toHaveBeenCalledWith(organization, undefined);
  });

  it("clears the organization's dashboard access on organization.deleted", async () => {
    const response = await POST(await delivery({ type: "organization.deleted", data: { organization_id: "42" } }));
    expect(response.status).toBe(200);
    expect(clearDeletedOrganization).toHaveBeenCalledWith("42");
    expect(syncOrganizationCopy).not.toHaveBeenCalled();
  });
});
