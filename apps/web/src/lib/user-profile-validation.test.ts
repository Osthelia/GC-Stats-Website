import { describe, expect, it } from "vitest";
import { validateUserProfileInput, type UserProfileInput } from "./user-profile-validation";

const valid: UserProfileInput = {
  name: "Alice",
  username: "alice_01",
  pronouns: "",
  bio: "Hello there",
  fanTeams: {} as UserProfileInput["fanTeams"],
  socials: {},
};

describe("validateUserProfileInput", () => {
  it("accepts a valid profile and trims it", () => {
    const out = validateUserProfileInput({ ...valid, name: "  Alice ", bio: " hi " });
    expect(out.fieldErrors).toEqual({});
    expect(out).toMatchObject({ name: "Alice", bio: "hi", pronouns: null });
  });

  it("requires a name and caps its length", () => {
    expect(validateUserProfileInput({ ...valid, name: " " }).fieldErrors.name).toBe("required");
    expect(validateUserProfileInput({ ...valid, name: "a".repeat(256) }).fieldErrors.name).toBe("tooLong");
  });

  it.each(["", "ab", "has space", "a".repeat(33), "é_accent"])("rejects the username %j", (username) => {
    expect(validateUserProfileInput({ ...valid, username }).fieldErrors.username).toBeDefined();
  });

  it("keeps the pronouns as free text", () => {
    expect(validateUserProfileInput({ ...valid, pronouns: " they/them " }).pronouns).toBe("they/them");
    expect(validateUserProfileInput({ ...valid, pronouns: "xe/xem" }).pronouns).toBe("xe/xem");
    expect(validateUserProfileInput({ ...valid, pronouns: "  " }).pronouns).toBeNull();
    expect(validateUserProfileInput({ ...valid, pronouns: "a".repeat(65) }).fieldErrors.pronouns).toBe("invalid");
  });

  it("caps the bio and refuses links in it", () => {
    expect(validateUserProfileInput({ ...valid, bio: "a".repeat(2001) }).fieldErrors.bio).toBe("tooLong");
    for (const bio of ["see https://x.test", "go to www.x.test", "mysite.com", "twitch.tv"]) {
      expect(validateUserProfileInput({ ...valid, bio }).fieldErrors.bio).toBe("noLinks");
    }
  });

  it("accepts social links on the matching domain, subdomains included", () => {
    const out = validateUserProfileInput({ ...valid, socials: { twitter: "https://x.com/a", twitch: "https://m.twitch.tv/a", youtube: "https://youtu.be/a" } });
    expect(out.fieldErrors).toEqual({});
    expect(Object.keys(out.socials)).toEqual(["twitter", "twitch", "youtube"]);
  });

  it("refuses social links on another domain, lookalikes or other protocols", () => {
    const out = validateUserProfileInput({
      ...valid,
      socials: { twitter: "https://twitch.tv/a", twitch: "https://nottwitch.tv/a", instagram: "ftp://instagram.com/a", tiktok: "not a url" },
    });
    expect(Object.keys(out.fieldErrors).sort()).toEqual(["socials.instagram", "socials.tiktok", "socials.twitch", "socials.twitter"]);
    expect(out.socials).toEqual({});
  });

  it("skips empty social fields", () => {
    expect(validateUserProfileInput({ ...valid, socials: { twitter: "  " } }).socials).toEqual({});
  });
});
