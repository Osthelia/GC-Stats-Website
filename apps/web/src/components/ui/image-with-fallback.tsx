/**
 * GC-Stats - image-with-fallback
 *
 * A plain <img> that shows `fallback` when there is no image or it can't be loaded, even if it failed before the page
 * was hydrated.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import type { ImgHTMLAttributes, ReactNode } from "react";
import { useImageWithRetry } from "@/lib/use-image-with-retry";

export function ImageWithFallback({
  src,
  fallback,
  alt = "",
  ...props
}: Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "onError"> & { src: string | null | undefined; fallback: ReactNode }) {
  const { imgRef, attemptSrc, failed, handleError } = useImageWithRetry(src ?? null);
  if (!attemptSrc || failed) return fallback;
  return <img {...props} ref={imgRef} src={attemptSrc} alt={alt} onError={handleError} />;
}
