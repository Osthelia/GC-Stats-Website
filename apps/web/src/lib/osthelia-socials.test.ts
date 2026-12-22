/**
 * GC-Stats - osthelia-socials.test
 *
 * Tests for osthelia-socials.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { socialsFromForm, socialsToForm } from "./osthelia-socials";

const stored = [
  { platform: "mastodon", handle: "https://example.social/@a" },
  { platform: "twitch", handle: "https://twitch.tv/a" },
];

describe("socials", () => {
  it("shows only the platforms the site edits", () => {
    expect(socialsToForm(stored)).toEqual({ twitch: "https://twitch.tv/a" });
  });

  it("keeps the other platforms when saving", () => {
    expect(socialsFromForm(stored, { twitch: "", youtube: " https://youtube.com/a " })).toEqual([
      { platform: "mastodon", handle: "https://example.social/@a" },
      { platform: "youtube", handle: "https://youtube.com/a" },
    ]);
  });

  it("saves an empty list when nothing is left", () => {
    expect(socialsFromForm([], {})).toEqual([]);
  });
});
