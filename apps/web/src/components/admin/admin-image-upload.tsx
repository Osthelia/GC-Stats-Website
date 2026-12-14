/**
 * GC-Stats - admin-image-upload
 *
 * The dashboard-ui image upload bound to the app presets and translations.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { ImageRequirementsHint, ImageUploadField, useImagePicker, type ImageUploadLabels } from "@osthelia/dashboard-ui/components/image-upload";
import { formatLabel } from "@osthelia/dashboard-ui/lib/image";
import { IMAGE_PRESETS, type ImagePresetName } from "@/lib/image-upload";

function useImageLabels(presetName: ImagePresetName): ImageUploadLabels {
  const t = useTranslations("imageUpload");
  const preset = IMAGE_PRESETS[presetName];
  const formats = preset.accept.map(formatLabel).join(", ");

  return {
    requirementsTitle: t("constraintsTitle"),
    requirements: [
      t("constraintFormats", { formats }),
      t("constraintWeight", { max: preset.maxMb }),
      t("constraintMinSide", { min: preset.minSide }),
      t("constraintRatio", { ratio: preset.ratioLabel }),
      t("constraintOutput", { max: preset.outputMax }),
    ],
    dropzone: t("dropzone"),
    dropzoneHint: t("dropzoneHint"),
    checking: t("checking"),
    editCrop: t("editCrop"),
    replace: t("replace"),
    remove: t("remove"),
    sourceError: (error) => t(`error.${error}`, { max: preset.maxMb, min: preset.minSide, formats }),
    cropTitle: t("cropTitle"),
    cropDescription: preset.allowPadding ? t("cropDescriptionPadding") : t("cropDescription"),
    zoom: t("zoom"),
    zoomIn: t("zoomIn"),
    zoomOut: t("zoomOut"),
    fit: t("fit"),
    reset: t("reset"),
    cancel: t("cancel"),
    apply: t("apply"),
    applying: t("applying"),
    cropTooSmall: t("error.tooSmall", { min: preset.minSide }),
    exportFailed: t("exportFailed"),
  };
}

export function AdminImageUploadField({
  preset,
  ...props
}: Omit<React.ComponentProps<typeof ImageUploadField>, "preset" | "labels"> & { preset: ImagePresetName }) {
  const labels = useImageLabels(preset);
  return <ImageUploadField {...props} preset={IMAGE_PRESETS[preset]} labels={labels} />;
}

export function AdminImageRequirementsHint({ preset }: { preset: ImagePresetName }) {
  return <ImageRequirementsHint labels={useImageLabels(preset)} />;
}

export function useAdminImagePicker({ preset, onPick }: { preset: ImagePresetName; onPick: (file: File) => void }) {
  const labels = useImageLabels(preset);
  return useImagePicker({ preset: IMAGE_PRESETS[preset], labels, onPick });
}
