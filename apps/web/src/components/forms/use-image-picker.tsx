/**
 * GC-Stats - use-image-picker
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useImagePickerState } from "@osthelia/dashboard-ui/hooks/use-image-upload";
import { ImageCropDialog } from "@/components/forms/image-crop-dialog";
import { IMAGE_PRESETS, type ImagePresetName } from "@/lib/image-upload";

/** Public site file choice and crop dialog. `onPick` receives the cropped file, `note` is added to the dialog description. */
export function useImagePicker({ preset: presetName, note, onPick }: { preset: ImagePresetName; note?: string; onPick: (file: File) => void }) {
  const preset = IMAGE_PRESETS[presetName];
  const { inputProps, crop, ...picker } = useImagePickerState({ preset, onPick });
  const element = (
    <>
      <input {...inputProps} />
      {crop && <ImageCropDialog {...crop} preset={preset} note={note} />}
    </>
  );

  return { ...picker, element };
}
