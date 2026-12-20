/**
 * GC-Stats - resources-translate
 *
 * Fills the missing machine translations of a resource category or link from
 * its English source, one DeepL request per locale.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { ResourceTranslations } from "@gc-stats/db";
import { deeplTranslate } from "@/lib/deepl";
import { routing, type AppLocale } from "@/i18n/routing";
import { RESOURCE_DESCRIPTION_MAX, RESOURCE_KEPT_TERMS, RESOURCE_TITLE_MAX, type ResourceText } from "@/lib/resources";

const CONCURRENCY = 4;
const KEEP_TAG = "keep";
// A braced name, or one of the always kept ones.
const KEPT_RE = new RegExp(String.raw`\{([^{}]+)\}|\b(${RESOURCE_KEPT_TERMS.join("|")})\b`, "gi");

const escapeXml = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function toXml(text: string): string {
  let xml = "";
  let end = 0;
  for (const match of text.matchAll(KEPT_RE)) {
    xml += `${escapeXml(text.slice(end, match.index))}<${KEEP_TAG}>${escapeXml(match[1] ?? match[0])}</${KEEP_TAG}>`;
    end = match.index + match[0].length;
  }
  return xml + escapeXml(text.slice(end));
}

// "&amp;" goes last so an escaped entity is not decoded twice.
const fromXml = (xml: string) =>
  xml
    .replaceAll(`<${KEEP_TAG}>`, "")
    .replaceAll(`</${KEEP_TAG}>`, "")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");

type TargetLocale = Exclude<AppLocale, "en">;

const DEEPL_TARGETS: Record<TargetLocale, string> = {
  fr: "FR",
  es: "ES",
  pt: "PT-BR",
  tr: "TR",
  ja: "JA",
  ko: "KO",
  de: "DE",
  zh: "ZH-HANS",
  it: "IT",
  pl: "PL",
  ar: "AR",
  th: "TH",
  id: "ID",
  vi: "VI",
  fil: "TL",
  "zh-TW": "ZH-HANT",
};

/** Returns a new translations object, the locales DeepL failed on stay missing (English is shown). */
export async function fillResourceTranslations(entry: ResourceText): Promise<ResourceTranslations> {
  const result: ResourceTranslations = { ...entry.translations };
  const queue = routing.locales.filter((locale): locale is TargetLocale => locale !== "en");

  async function translate(locale: TargetLocale): Promise<void> {
    const current = result[locale] ?? {};
    const missing: { field: "title" | "description"; text: string; max: number }[] = [];
    if (!current.title) missing.push({ field: "title", text: entry.titleEn, max: RESOURCE_TITLE_MAX * 2 });
    if (entry.descriptionEn && !current.description) {
      missing.push({ field: "description", text: entry.descriptionEn, max: RESOURCE_DESCRIPTION_MAX * 2 });
    }
    if (missing.length === 0) return;

    const translated = await deeplTranslate(
      missing.map((m) => toXml(m.text)),
      DEEPL_TARGETS[locale],
      "EN",
      KEEP_TAG,
    );
    if (!translated) return;
    const next = { ...current };
    missing.forEach((m, i) => {
      const text = fromXml(translated[i]?.text ?? "")
        .trim()
        .slice(0, m.max);
      if (text) next[m.field] = text;
    });
    result[locale] = next;
  }

  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (let locale = queue.shift(); locale; locale = queue.shift()) await translate(locale);
    }),
  );
  return result;
}
