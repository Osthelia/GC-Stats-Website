"use client";

/** Image upload of the dashboard: file field, crop dialog and requirements. Texts come from the app through `labels`. */

import { useEffect, useState } from "react";
import Cropper from "react-easy-crop";
import { ImageOffIcon, InfoIcon, Maximize2Icon, RotateCcwIcon, UploadIcon, ZoomInIcon, ZoomOutIcon } from "lucide-react";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@osthelia/dashboard-ui/components/dialog";
import { Slider } from "@osthelia/dashboard-ui/components/slider";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@osthelia/dashboard-ui/components/tooltip";
import { useFilePreview, useImageCrop, useImagePickerState } from "@osthelia/dashboard-ui/hooks/use-image-upload";
import type { ImagePreset, ImageSourceError } from "@osthelia/dashboard-ui/lib/image";
import { cn } from "@osthelia/dashboard-ui/lib/utils";

type ImageUploadLabels = {
  requirementsTitle: string;
  requirements: string[];
  dropzone: string;
  dropzoneHint: string;
  checking: string;
  editCrop: string;
  replace: string;
  remove: string;
  sourceError: (error: ImageSourceError) => string;
  cropTitle: string;
  cropDescription: string;
  zoom: string;
  zoomIn: string;
  zoomOut: string;
  fit: string;
  reset: string;
  cancel: string;
  apply: string;
  applying: string;
  cropTooSmall: string;
  exportFailed: string;
};

/** The (i) icon listing what a file must satisfy. */
function ImageRequirementsHint({ labels, className }: { labels: ImageUploadLabels; className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={[labels.requirementsTitle, ...labels.requirements].join(", ")}
          className={cn(
            "inline-flex cursor-help rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 active:brightness-95",
            className,
          )}
        >
          <InfoIcon className="size-4" aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        <span className="font-medium">{labels.requirementsTitle}</span>
        <ul className="list-disc pl-4 text-left">
          {labels.requirements.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </TooltipContent>
    </Tooltip>
  );
}

/** Crop frame with zoom, and a zoom out that adds a transparent margin when the preset allows it. */
function ImageCropDialog({
  src,
  fileName,
  preset,
  labels,
  onCancel,
  onConfirm,
}: {
  src: string;
  fileName: string;
  preset: ImagePreset;
  labels: ImageUploadLabels;
  onCancel: () => void;
  onConfirm: (file: File) => void;
}) {
  const crop = useImageCrop({ src, fileName, preset, onConfirm });

  return (
    <Dialog open onOpenChange={(next) => !next && !crop.exporting && onCancel()}>
      <DialogContent className="sm:max-w-xl" onAnimationEnd={crop.onAnimationEnd}>
        <DialogHeader>
          <DialogTitle>{labels.cropTitle}</DialogTitle>
          <DialogDescription>{labels.cropDescription}</DialogDescription>
        </DialogHeader>

        <div className="relative h-72 w-full overflow-hidden rounded-xl bg-muted sm:h-80">
          {crop.ready && <Cropper {...crop.cropperProps} />}
          {!crop.loaded && (
            <div className="absolute inset-0 flex items-center justify-center">
              <Spinner className="size-6 text-muted-foreground" />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon-sm" aria-label={labels.zoomOut} title={labels.zoomOut} disabled={crop.exporting} onClick={crop.zoomOut}>
            <ZoomOutIcon />
          </Button>
          <Slider
            className="min-w-0 flex-1"
            aria-label={labels.zoom}
            min={crop.slider.min}
            max={crop.slider.max}
            step={crop.slider.step}
            value={[crop.slider.value]}
            onValueChange={([value]) => value !== undefined && crop.slider.onChange(value)}
            disabled={crop.exporting || !crop.loaded}
          />
          <Button variant="outline" size="icon-sm" aria-label={labels.zoomIn} title={labels.zoomIn} disabled={crop.exporting} onClick={crop.zoomIn}>
            <ZoomInIcon />
          </Button>
        </div>

        <div className="flex flex-wrap gap-2">
          {preset.allowPadding && (
            <Button variant="outline" size="sm" disabled={crop.exporting || !crop.loaded} onClick={crop.fitWhole}>
              <Maximize2Icon />
              {labels.fit}
            </Button>
          )}
          <Button variant="outline" size="sm" disabled={crop.exporting} onClick={crop.reset}>
            <RotateCcwIcon />
            {labels.reset}
          </Button>
        </div>

        {crop.tooSmall && (
          <p role="alert" className="text-xs text-destructive">
            {labels.cropTooSmall}
          </p>
        )}
        {crop.failed && (
          <p role="alert" className="text-xs text-destructive">
            {labels.exportFailed}
          </p>
        )}

        <DialogFooter>
          <Button variant="outline" disabled={crop.exporting} onClick={onCancel}>
            {labels.cancel}
          </Button>
          <Button disabled={!crop.canConfirm} onClick={crop.confirm}>
            {crop.exporting && <Spinner />}
            {crop.exporting ? labels.applying : labels.apply}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * File choice and crop dialog, for the buttons that upload straight away. Render `element` once
 * next to the button, `onPick` receives the cropped file.
 */
function useImagePicker({ preset, labels, onPick }: { preset: ImagePreset; labels: ImageUploadLabels; onPick: (file: File) => void }) {
  const { inputProps, crop, ...picker } = useImagePickerState({ preset, onPick });
  const element = (
    <>
      <input {...inputProps} />
      {crop && <ImageCropDialog {...crop} preset={preset} labels={labels} />}
    </>
  );
  return { ...picker, element, errorText: picker.error ? labels.sourceError(picker.error) : null };
}

/** Single image field: checks the file, then lets the user crop and zoom before it is handed over as a regular `File`. */
function ImageUploadField({
  id,
  preset,
  labels,
  file,
  onChange,
  error,
  disabled,
}: {
  id: string;
  preset: ImagePreset;
  labels: ImageUploadLabels;
  file: File | null;
  onChange: (file: File | null) => void;
  /** Server side error, shown under the field next to any local one. */
  error?: string;
  disabled?: boolean;
}) {
  const picker = useImagePicker({ preset, labels, onPick: onChange });
  const preview = useFilePreview(file);
  const [dragging, setDragging] = useState(false);

  // The originals are dropped once the parent clears the value.
  const { reset } = picker;
  useEffect(() => {
    if (!file) reset();
  }, [file, reset]);

  const errorText = picker.errorText ?? error;

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        {file && preview.url ? (
          <div className="flex items-center gap-3 rounded-xl border border-border p-2 pr-8">
            {preview.failed ? (
              <div className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-muted">
                <ImageOffIcon className="size-5 text-muted-foreground" />
              </div>
            ) : (
              <img src={preview.url} alt="" className="size-16 shrink-0 rounded-lg bg-muted object-contain" onError={preview.onError} />
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="truncate text-xs text-muted-foreground">{file.name}</span>
              <div className="flex flex-wrap gap-1.5">
                {picker.canRecrop && (
                  <Button type="button" variant="outline" size="xs" disabled={disabled} onClick={picker.recrop}>
                    {labels.editCrop}
                  </Button>
                )}
                <Button type="button" variant="outline" size="xs" disabled={disabled} onClick={picker.openFilePicker}>
                  {labels.replace}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  className="text-destructive hover:text-destructive"
                  disabled={disabled}
                  onClick={() => {
                    picker.clearError();
                    onChange(null);
                  }}
                >
                  {labels.remove}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            id={id}
            disabled={disabled || picker.checking}
            aria-invalid={!!errorText}
            onClick={picker.openFilePicker}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              setDragging(false);
              if (!disabled) picker.handleDrop(e);
            }}
            className={cn(
              "flex w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-8 py-6 text-center text-sm transition-all outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive",
              dragging ? "border-primary bg-primary/10" : "border-border bg-muted/40 hover:border-primary/60",
            )}
          >
            {picker.checking ? <Spinner className="size-5 text-muted-foreground" /> : <UploadIcon className="size-5 text-muted-foreground" />}
            <span className="font-medium">{picker.checking ? labels.checking : labels.dropzone}</span>
            <span className="text-xs text-muted-foreground">{labels.dropzoneHint}</span>
          </button>
        )}
        {/* Outside the dropzone button, buttons cannot be nested. */}
        <ImageRequirementsHint labels={labels} className="absolute top-2 right-2" />
      </div>

      {picker.element}

      {errorText && (
        <p role="alert" className="text-xs text-destructive">
          {errorText}
        </p>
      )}
    </div>
  );
}

export { ImageUploadField, ImageCropDialog, ImageRequirementsHint, useImagePicker };
export type { ImageUploadLabels };
