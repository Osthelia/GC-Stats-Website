import { describe, expect, it } from "vitest";
import { isDiscordWebhookUrl, isPrivateAddress, validateWebhookUrl } from "./url-guard";

describe("validateWebhookUrl", () => {
  it("accepts a public https url", () => {
    expect(validateWebhookUrl(" https://example.com/hook ")).toEqual({ ok: true, url: "https://example.com/hook" });
  });

  it("requires a string", () => {
    expect(validateWebhookUrl(undefined)).toEqual({ ok: false, error: "required" });
    expect(validateWebhookUrl("  ")).toEqual({ ok: false, error: "required" });
  });

  it("refuses an overlong url", () => {
    expect(validateWebhookUrl(`https://example.com/${"a".repeat(5000)}`)).toEqual({ ok: false, error: "tooLong" });
  });

  it("refuses malformed urls, plain http and credentials", () => {
    expect(validateWebhookUrl("not a url")).toEqual({ ok: false, error: "invalid" });
    expect(validateWebhookUrl("http://example.com")).toEqual({ ok: false, error: "notHttps" });
    expect(validateWebhookUrl("https://user:pw@example.com")).toEqual({ ok: false, error: "credentials" });
  });

  it.each([
    "https://localhost/x",
    "https://intranet/x",
    "https://printer.local/x",
    "https://svc.internal/x",
    "https://127.0.0.1/x",
    "https://10.1.2.3/x",
    "https://192.168.1.1/x",
    "https://169.254.169.254/x",
    "https://[::1]/x",
    "https://[fe80::1]/x",
    "https://[::ffff:127.0.0.1]/x",
  ])("refuses the private host %s", (url) => {
    expect(validateWebhookUrl(url)).toEqual({ ok: false, error: "privateHost" });
  });

  it("accepts a public IP", () => {
    expect(validateWebhookUrl("https://8.8.8.8/x").ok).toBe(true);
  });
});

describe("isPrivateAddress", () => {
  it("flags private ranges", () => {
    for (const ip of ["0.0.0.0", "10.0.0.1", "100.64.0.1", "127.0.0.1", "172.16.0.1", "172.31.255.255", "192.168.0.1", "224.0.0.1", "fc00::1", "::1"]) {
      expect(isPrivateAddress(ip)).toBe(true);
    }
  });

  it("lets public addresses through", () => {
    for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700:4700::1111"]) expect(isPrivateAddress(ip)).toBe(false);
  });

  it("refuses anything that is not an IP", () => {
    expect(isPrivateAddress("example.com")).toBe(true);
  });
});

describe("isDiscordWebhookUrl", () => {
  it("matches discord webhook urls", () => {
    expect(isDiscordWebhookUrl("https://discord.com/api/webhooks/123/abc_DEF-1")).toBe(true);
    expect(isDiscordWebhookUrl("https://discord.com/api/v10/webhooks/123/abc")).toBe(true);
    expect(isDiscordWebhookUrl("https://canary.discord.com/api/webhooks/123/abc/")).toBe(true);
  });

  it("refuses other hosts and paths", () => {
    expect(isDiscordWebhookUrl("https://example.com/api/webhooks/123/abc")).toBe(false);
    expect(isDiscordWebhookUrl("https://discord.com/channels/123")).toBe(false);
    expect(isDiscordWebhookUrl("https://discord.com/api/webhooks/abc/abc")).toBe(false);
  });
});
