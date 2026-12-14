/**
 * GC-Stats - image-crop-dialog
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import Cropper from "react-easy-crop";
import { useTranslations } from "next-intl";
import { Loader2, Maximize2, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import { useImageCrop } from "@osthelia/dashboard-ui/hooks/use-image-upload";
import type { ImagePreset } from "@osthelia/dashboard-ui/lib/image";

/** Look of the public site upload, the dashboard has its own in dashboard-ui. */
export const IMAGE_FIELD_STYLES = {
  content: "rounded-2xl border border-neutral-800 bg-[var(--gcs-surface-3)] text-neutral-50 shadow-[0_22px_50px_rgba(0,0,0,.72)] ring-0 sm:max-w-xl",
  stage: "bg-[var(--gcs-surface-2)]",
  text: "text-neutral-400",
  error: "text-[#e08585]",
  iconButton: "border border-neutral-700 bg-[var(--gcs-surface-2)] text-neutral-200 hover:border-[#e4ae22]/60",
  primary: "bg-[#e4ae22] text-[#0e0e0e] hover:bg-[#c9981d] active:bg-[#b3860f]",
  secondary: "border border-neutral-700 bg-[var(--gcs-surface-2)] text-neutral-200 hover:border-[#e4ae22]/60",
} as const;

const BUTTON_BASE =
  "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition-all active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50";
/** Crop frame with zoom, and a zoom out that adds a transparent margin when the preset allows it. */
export function ImageCropDialog({
  src,
  fileName,
  preset,
  onCancel,
  onConfirm,
}: {
  src: string;
  fileName: string;
  preset: ImagePreset;
  onCancel: () => void;
  onConfirm: (file: File) => void;
}) {
  const t = useTranslations("imageUpload");
  const st = IMAGE_FIELD_STYLES;
  const { ready, loaded, exporting, failed, tooSmall, canConfirm, confirm, onAnimationEnd, fitWhole, reset, zoomIn, zoomOut, slider, cropperProps } =
    useImageCrop({ src, fileName, preset, onConfirm });
  const iconButton = cn(BUTTON_BASE, "size-8 p-0", st.iconButton);

  return (
    <Dialog open onOpenChange={(next) => !next && !exporting && onCancel()}>
      <DialogContent className={st.content} onAnimationEnd={onAnimationEnd}>
        <DialogHeader>
          <DialogTitle>{t("cropTitle")}</DialogTitle>
          <DialogDescription className={st.text}>{preset.allowPadding ? t("cropDescriptionPadding") : t("cropDescription")}</DialogDescription>
        </DialogHeader>

        <div className={cn("relative h-72 w-full overflow-hidden rounded-lg sm:h-80", st.stage)}>
          {ready && <Cropper {...cropperProps} />}
          {!loaded && (
            <div className="absolute inset-0 flex items-center justify-center">
              <Loader2 className={cn("size-6 animate-spin", st.text)} />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={t("zoomOut")}
            title={t("zoomOut")}
            className={iconButton}
            disabled={exporting}
            onClick={zoomOut}
          >
            <ZoomOut className="size-4" />
          </button>
          <Slider
            className="min-w-0 flex-1"
            aria-label={t("zoom")}
            min={slider.min}
            max={slider.max}
            step={slider.step}
            value={slider.value}
            onValueChange={(v) => slider.onChange(v as number)}
            disabled={exporting || !loaded}
          />
          <button
            type="button"
            aria-label={t("zoomIn")}
            title={t("zoomIn")}
            className={iconButton}
            disabled={exporting}
            onClick={zoomIn}
          >
            <ZoomIn className="size-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {preset.allowPadding && (
            <button type="button" className={cn(BUTTON_BASE, st.secondary)} disabled={exporting || !loaded} onClick={fitWhole}>
              <Maximize2 className="size-4" />
              {t("fit")}
            </button>
          )}
          <button type="button" className={cn(BUTTON_BASE, st.secondary)} disabled={exporting} onClick={reset}>
            <RotateCcw className="size-4" />
            {t("reset")}
          </button>
        </div>

        {tooSmall && (
          <p role="alert" className={cn("text-xs", st.error)}>
            {t("error.tooSmall", { min: preset.minSide })}
          </p>
        )}
        {failed && (
          <p role="alert" className={cn("text-xs", st.error)}>
            {t("exportFailed")}
          </p>
        )}

        <DialogFooter>
          <button type="button" className={cn(BUTTON_BASE, st.secondary)} disabled={exporting} onClick={onCancel}>
            {t("cancel")}
          </button>
          <button type="button" className={cn(BUTTON_BASE, st.primary)} disabled={!canConfirm} onClick={confirm}>
            {exporting && <Loader2 className="size-4 animate-spin" />}
            {exporting ? t("applying") : t("apply")}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
