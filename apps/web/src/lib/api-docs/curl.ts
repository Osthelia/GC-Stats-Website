/**
 * GC-Stats - curl
 *
 * The cURL command of a POST call with a JSON body. Safe to import client side.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

/** Single quoted for a POSIX shell: an apostrophe in a value closes, escapes and reopens the string. */
export function postCurl(url: string, body: string): string {
  return `curl -X POST "${url}" -H "x-api-key: YOUR_API_KEY" -H "content-type: application/json" -d '${body.replaceAll("'", "'\\''")}'`;
}
