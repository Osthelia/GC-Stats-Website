/**
 * GC-Stats - image-upload
 *
 * Client side image constraints, one preset per kind of upload. The checks and
 * the crop live in dashboard-ui, the server stays the source of truth.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { ImagePreset } from "@osthelia/dashboard-ui/lib/image";
import { PHOTO_ACCEPT, PHOTO_MAX_MB, PHOTO_MIN_SIDE } from "@/lib/change-request-fields";

const RASTER = ["image/png", "image/jpeg", "image/webp"] as const;

export const IMAGE_PRESETS = {
  logo: { accept: RASTER, maxMb: 10, minSide: 100, aspect: 1, ratioLabel: "1:1", outputMax: 1024, allowPadding: true, keepGif: false },
  photo: {
    accept: PHOTO_ACCEPT.split(","),
    maxMb: PHOTO_MAX_MB,
    minSide: PHOTO_MIN_SIDE,
    aspect: 1,
    ratioLabel: "1:1",
    outputMax: 1200,
    allowPadding: true,
    keepGif: false,
  },
  // The Osthelia profile picture, which Osthelia ID stores at 512 px.
  avatar: { accept: RASTER, maxMb: 10, minSide: 100, aspect: 1, ratioLabel: "1:1", outputMax: 512, allowPadding: true, keepGif: false },
  cover: { accept: [...RASTER, "image/gif"], maxMb: 10, minSide: 400, aspect: 16 / 9, ratioLabel: "16:9", outputMax: 1600, allowPadding: true, keepGif: true },
  article: { accept: RASTER, maxMb: 10, minSide: 400, aspect: 16 / 9, ratioLabel: "16:9", outputMax: 1600, allowPadding: true, keepGif: false },
  emote: { accept: [...RASTER, "image/gif"], maxMb: 10, minSide: 32, aspect: 1, ratioLabel: "1:1", outputMax: 512, allowPadding: true, keepGif: true },
} as const satisfies Record<string, ImagePreset>;

export type ImagePresetName = keyof typeof IMAGE_PRESETS;
