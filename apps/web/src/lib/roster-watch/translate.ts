/**
 * GC-Stats - translate
 *
 * English translation of a tweet with the DeepL Free API. Never throws, a missing
 * translation only means the original text is shown.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { deeplTranslate } from "@/lib/deepl";

const MAX_LENGTH = 2000;

export type TranslateFn = (text: string) => Promise<string | null>;

/** Null when there is nothing to translate, the text is already English, no key is set or DeepL fails. */
export const translateToEnglish: TranslateFn = async (text) => {
  const source = text.trim();
  if (!source) return null;

  const translation = (await deeplTranslate([source], "EN-US"))?.[0];
  if (!translation?.text || translation.detected_source_language?.toUpperCase().startsWith("EN")) return null;
  return translation.text.trim().slice(0, MAX_LENGTH) || null;
};
