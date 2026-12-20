import { describe, expect, it } from "vitest";
import { twitchLoginFrom } from "./twitch-login";

describe("twitchLoginFrom", () => {
  it("reads the login of a Twitch link", () => {
    for (const value of [
      "https://twitch.tv/Akave_Esports",
      "https://www.twitch.tv/akave_esports/",
      "http://m.twitch.tv/akave_esports?sr=a",
      "twitch.tv/akave_esports/about",
      "  akave_esports ",
    ]) {
      expect(twitchLoginFrom(value)).toBe("akave_esports");
    }
  });

  it("rejects what is not a Twitch channel", () => {
    for (const value of ["https://t.co/65G8h754uN", "https://youtube.com/@name", "https://nottwitch.tv/name", "https://twitch.tv/", "", null, 12]) {
      expect(twitchLoginFrom(value)).toBeNull();
    }
  });
});
