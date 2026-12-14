/**
 * GC-Stats - deepl
 *
 * Minimal DeepL Free API client. Never throws, a missing translation only
 * means the original text is shown.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

const API_URL = "https://api-free.deepl.com/v2/translate";
const TIMEOUT_MS = 15_000;

export type DeepLTranslation = { detected_source_language?: string; text?: string };

/**
 * Null when no key is set or DeepL fails. Results keep the order of `texts`.
 * With `ignoreTag`, texts are XML and the content of that tag is left as is.
 */
export async function deeplTranslate(texts: string[], targetLang: string, sourceLang?: string, ignoreTag?: string): Promise<DeepLTranslation[] | null> {
  const apiKey = process.env.DEEPL_API_KEY;
  if (!apiKey || texts.length === 0) return null;

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { Authorization: `DeepL-Auth-Key ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        text: texts,
        target_lang: targetLang,
        source_lang: sourceLang,
        ...(ignoreTag ? { tag_handling: "xml", ignore_tags: [ignoreTag] } : {}),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      console.error("[deepl] responded %d for target %s", response.status, targetLang);
      return null;
    }
    return ((await response.json()) as { translations?: DeepLTranslation[] }).translations ?? null;
  } catch (error) {
    console.error("[deepl] request failed", error);
    return null;
  }
}
