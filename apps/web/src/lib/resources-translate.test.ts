/**
 * GC-Stats - resources-translate test
 *
 * DeepL is stubbed, no network.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { fillResourceTranslations } from "./resources-translate";
import { hasUnbalancedBraces, localizeResource } from "./resources";
import { routing } from "@/i18n/routing";

const entry = { titleEn: "Rulebook", descriptionEn: null, translations: { de: { title: "Regelwerk" } } };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("fillResourceTranslations", () => {
  it("only requests the missing locales", async () => {
    vi.stubEnv("DEEPL_API_KEY", "key");
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ translations: [{ text: "X" }] })));
    vi.stubGlobal("fetch", fetchMock);

    const result = await fillResourceTranslations(entry);

    // Every locale but English (source) and German (already there).
    expect(fetchMock).toHaveBeenCalledTimes(routing.locales.length - 2);
    expect(result.de).toEqual({ title: "Regelwerk" });
    expect(result.es).toEqual({ title: "X" });
    expect(result.fr).toEqual({ title: "X" });
  });

  it("keeps what it has when DeepL fails", async () => {
    vi.stubEnv("DEEPL_API_KEY", "key");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    expect(await fillResourceTranslations(entry)).toEqual(entry.translations);
  });
});

describe("kept names", () => {
  it("protects braced and always kept names, and escapes the rest", async () => {
    vi.stubEnv("DEEPL_API_KEY", "key");
    const bodies: { text: string[]; ignore_tags: string[] }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (_url: string, init: { body: string }) => {
        const body = JSON.parse(init.body) as (typeof bodies)[number];
        bodies.push(body);
        return new Response(JSON.stringify({ translations: body.text.map((text) => ({ text })) }));
      }),
    );

    const result = await fillResourceTranslations({ titleEn: "{Challengers} & Game Changers <EU>", descriptionEn: null, translations: {} });

    expect(bodies[0]?.text).toEqual(["<keep>Challengers</keep> &amp; <keep>Game Changers</keep> &lt;EU&gt;"]);
    expect(bodies[0]?.ignore_tags).toEqual(["keep"]);
    expect(result.es?.title).toBe("Challengers & Game Changers <EU>");
  });

  it("hides the braces in English and flags unpaired ones", () => {
    expect(localizeResource({ titleEn: "{Challengers} rules", translations: {} }, "en").title).toBe("Challengers rules");
    expect(hasUnbalancedBraces("{Challengers rules")).toBe(true);
    expect(hasUnbalancedBraces("{Challengers} rules")).toBe(false);
  });
});

describe("localizeResource", () => {
  it("uses the translation, else English", () => {
    expect(localizeResource(entry, "de").title).toBe("Regelwerk");
    expect(localizeResource(entry, "ja").title).toBe("Rulebook");
  });
});
