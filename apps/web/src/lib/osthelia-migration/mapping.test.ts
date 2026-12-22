import { describe, expect, it } from "vitest";
import { generateSecret } from "otplib";
import { isBase32Secret, isSkippedProvider, ostheliaName, parseRecoveryCodes, pronounsText, splitOrganizationSocials, splitUserSocials } from "./mapping";
import { symmetricDecrypt } from "better-auth/crypto";
import { ostheliaCipher } from "./cipher";
import { gcStatsTotp, ostheliaTotp } from "./verify";

describe("pronouns", () => {
  it("maps GC-Stats' numbers to text and keeps 'not set' empty", () => {
    expect(pronounsText(0)).toBe("she/her");
    expect(pronounsText(1)).toBe("he/him");
    expect(pronounsText(2)).toBe("they/them");
    expect(pronounsText(null)).toBeNull();
  });

  it("has no text for an unknown number", () => {
    expect(pronounsText(3)).toBeUndefined();
  });
});

describe("socials", () => {
  it("splits the object into links in the form's order, unknown keys last, values unchanged", () => {
    const { links, invalidKeys } = splitUserSocials({ zeta: "z", discord: "https://discord.gg/x", twitter: " https://x.com/a ", alpha: "a", twitch: "" });
    expect(links).toEqual([
      { platform: "twitter", handle: "https://x.com/a" },
      { platform: "discord", handle: "https://discord.gg/x" },
      { platform: "alpha", handle: "a" },
      { platform: "zeta", handle: "z" },
    ]);
    expect(invalidKeys).toEqual([]);
  });

  it("uses the organization form's order for organizations", () => {
    expect(splitOrganizationSocials({ website: "https://w.example", twitter: "https://x.com/o" }).links.map((link) => link.platform)).toEqual([
      "twitter",
      "website",
    ]);
  });

  it("reports values that aren't text", () => {
    expect(splitUserSocials({ twitter: 1, twitch: "https://twitch.tv/a" })).toEqual({
      links: [{ platform: "twitch", handle: "https://twitch.tv/a" }],
      invalidKeys: ["twitter"],
    });
    expect(splitUserSocials([]).invalidKeys).toEqual(["(not an object)"]);
    expect(splitUserSocials(null)).toEqual({ links: [], invalidKeys: [] });
  });
});

describe("2FA data", () => {
  it("accepts base32 secrets only", () => {
    expect(isBase32Secret(generateSecret())).toBe(true);
    expect(isBase32Secret("not base32!")).toBe(false);
  });

  it("reads recovery codes as a list of strings", () => {
    expect(parseRecoveryCodes('["abcde-12345"]')).toEqual(["abcde-12345"]);
    expect(parseRecoveryCodes("[1]")).toBeUndefined();
    expect(parseRecoveryCodes("{")).toBeUndefined();
  });
});

describe("TOTP codes", () => {
  it("derives the RFC 6238 test code the way Osthelia ID reads an imported secret", () => {
    // RFC 6238, SHA-1, secret "12345678901234567890", T = 59 s: 94287082, last six digits.
    expect(ostheliaTotp("base32:GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 1)).toBe("287082");
  });

  it("agrees with GC-Stats' library, also for lowercase secrets", async () => {
    const secret = generateSecret();
    const epoch = 1_800_000_000;
    const expected = await gcStatsTotp(secret, epoch);
    expect(ostheliaTotp(`base32:${secret}`, Math.floor(epoch / 30))).toBe(expected);
    expect(ostheliaTotp(`base32:${secret.toLowerCase()}`, Math.floor(epoch / 30))).toBe(expected);
  });

  it("refuses a secret without the import prefix", () => {
    expect(() => ostheliaTotp("ABC", 1)).toThrow();
  });
});

describe("names and logins", () => {
  it("uses the username when there is no name", () => {
    expect(ostheliaName({ name: "Alice", username: "alice" })).toBe("Alice");
    expect(ostheliaName({ name: "  ", username: "alice" })).toBe("alice");
    expect(ostheliaName({ name: null, username: null })).toBeUndefined();
  });

  it("skips Logto logins only", () => {
    expect(isSkippedProvider("logto")).toBe(true);
    expect(isSkippedProvider("github")).toBe(false);
  });
});

describe("Osthelia ID cipher", () => {
  const secret = "test-only-osthelia-better-auth-secret-0123456789";

  it("encrypts so Better Auth decrypts with the plain secret, as Osthelia ID does", async () => {
    const encrypted = await ostheliaCipher(secret).encrypt("base32:ABC");
    expect(encrypted).not.toContain("ABC");
    expect(await symmetricDecrypt({ key: secret, data: encrypted })).toBe("base32:ABC");
    expect(await ostheliaCipher(secret).decrypt(encrypted)).toBe("base32:ABC");
  });

  it("refuses a short secret", () => {
    expect(() => ostheliaCipher("short")).toThrow();
  });
});
