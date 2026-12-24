/**
 * GC-Stats - themed-logo-image
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import { ImageOff } from "lucide-react";
import { useImageWithRetry } from "@/lib/use-image-with-retry";
import { cn } from "@/lib/utils";

/**
 * Renders a logo that follows the visitor's site theme (dark/light, see
 * lib/site-settings.tsx) — swapped purely via CSS ([data-site-theme] on
 * <html>, set before first paint) so there's never a client JS/hydration
 * flash. Renders a single <img> when both resolve to the same src, which is
 * the common case: most entities have no theme-specific logo uploaded yet.
 *
 * Falls back to a neutral tile if the stored URL 404s or otherwise fails to
 * load at runtime (file deleted from storage, CDN outage, etc.), or to `fallback` when one is given — every logo
 * needs a fallback, and the "no URL at all" case is already
 * handled by callers choosing not to render this component in the first
 * place.
 */
export function ThemedLogoImage({
  dark,
  light,
  alt,
  width,
  height,
  className,
  fallback,
}: {
  dark: string;
  light: string;
  alt: string;
  width: number;
  height: number;
  className?: string;
  /** What to show instead of the neutral tile, such as the initial of a person. */
  fallback?: ReactNode;
}) {
  const first = useImageWithRetry(dark);
  const second = useImageWithRetry(light);

  if (first.failed || (dark !== light && second.failed) || !first.attemptSrc || !second.attemptSrc) {
    return (
      fallback ?? (
        <div className={cn("flex items-center justify-center bg-muted text-muted-foreground", className)} style={{ width, height }}>
          <ImageOff className="size-1/2" />
        </div>
      )
    );
  }

  if (dark === light) {
    return (
      <Image ref={first.imgRef} src={first.attemptSrc} alt={alt} width={width} height={height} className={className} unoptimized onError={first.handleError} />
    );
  }

  return (
    <>
      <Image
        ref={first.imgRef}
        src={first.attemptSrc}
        alt={alt}
        width={width}
        height={height}
        className={cn(className, "site-light:hidden")}
        unoptimized
        onError={first.handleError}
      />
      <Image
        ref={second.imgRef}
        src={second.attemptSrc}
        alt={alt}
        width={width}
        height={height}
        className={cn(className, "hidden site-light:block")}
        unoptimized
        onError={second.handleError}
      />
    </>
  );
}
