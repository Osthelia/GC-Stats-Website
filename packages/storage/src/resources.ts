/**
 * GC-Stats - resources module
 *
 * Images of the public resources page: a single webp variant under
 * resources/uploads/. Only those keys are ever deleted, never an external URL.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { randomUUID } from "node:crypto";
import { convertToWebp } from "./image";
import { putObject, deleteObject, publicUrl } from "./s3";

const PREFIX = "resources/uploads/";
const MAX_SIDE = 512;
const QUALITY = 85;

export async function storeResourceImage(buffer: Buffer): Promise<{ url: string }> {
  const key = `${PREFIX}${randomUUID()}.webp`;
  const webp = await convertToWebp(buffer, { width: MAX_SIDE, height: MAX_SIDE, quality: QUALITY, fit: "inside" });
  await putObject(key, webp, "image/webp");
  return { url: publicUrl(key) };
}

/** No-op for any URL this module did not produce. */
export async function deleteResourceImage(url: string): Promise<void> {
  const index = url.indexOf(PREFIX);
  if (index === -1) return;
  const key = url.slice(index);
  if (publicUrl(key) === url) await deleteObject(key);
}
