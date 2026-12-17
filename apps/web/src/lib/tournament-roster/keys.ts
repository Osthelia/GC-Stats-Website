/**
 * GC-Stats - keys
 *
 * Keys under which a team named by an outside source is remembered.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

// Frozen list: these keys are stored, so they must not follow the wider folding of the search.
const ACCENTS: Record<string, string> = Object.fromEntries(
  ["a:àâäáãå", "e:èêëé", "i:ìîïí", "o:òôöóõø", "u:ùûüú", "y:ýÿ", "c:ç", "n:ñ", "ss:ß"].flatMap((group) => {
    const [plain, letters] = group.split(":") as [string, string];
    return [...letters].map((letter) => [letter, plain]);
  }),
);

/** Case, accents, spaces and punctuation don't change which team is meant. */
export function teamNameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[àâäáãåèêëéìîïíòôöóõøùûüúýÿçñß]/g, (c) => ACCENTS[c] ?? c)
    .replace(/[^\p{L}\p{N}]/gu, "");
}

export function teamHandleKey(handle: string): string {
  return `@${handle.toLowerCase()}`;
}
