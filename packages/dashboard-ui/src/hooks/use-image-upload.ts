"use client";

/** Headless logic of the image upload: file choice, checks and crop state. The looks live in the components. */

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { checkImageSource, exportCrop, type Area, type ImagePreset, type ImageSourceError } from "@osthelia/dashboard-ui/lib/image";

type Source = { name: string; url: string };

const MAX_ZOOM = 4;
/** Smallest the image gets relative to the exact fit, so the margin stays usable. */
const PADDING_FIT_RATIO = 0.25;
const ZOOM_STEP = 1.25;
/** Fallback when no open animation runs (reduced motion), the cropper must still mount. */
const OPEN_ANIMATION_FALLBACK_MS = 400;

/** File choice and constraint check. `crop` is set while the picked file has to be cropped, `onPick` receives the result. */
function useImagePickerState({ preset, onPick }: { preset: ImagePreset; onPick: (file: File) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  // `source` is the original behind the current result, `pending` a file picked but not cropped yet.
  const [source, setSource] = useState<Source | null>(null);
  const [pending, setPending] = useState<Source | null>(null);
  const [cropping, setCropping] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<ImageSourceError | null>(null);
  const urls = useRef({ source: null as Source | null, pending: null as Source | null });
  urls.current = { source, pending };

  useEffect(() => {
    return () => {
      for (const entry of [urls.current.source, urls.current.pending]) if (entry) URL.revokeObjectURL(entry.url);
    };
  }, []);

  async function handleFile(picked: File | null) {
    if (!picked) return;
    setError(null);
    setChecking(true);
    const result = await checkImageSource(picked, preset);
    setChecking(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (preset.keepGif && picked.type === "image/gif") {
      setSource((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return null;
      });
      onPick(picked);
      return;
    }
    setPending((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return { name: picked.name, url: URL.createObjectURL(picked) };
    });
    setCropping(true);
  }

  function handleDrop(e: DragEvent<HTMLElement>) {
    e.preventDefault();
    void handleFile(e.dataTransfer.files?.[0] ?? null);
  }

  /** Drops every original and closes the crop, used when the parent clears its value. */
  const reset = useCallback(() => {
    setCropping(false);
    setSource((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
    setPending((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  const active = pending ?? source;

  const inputProps = {
    ref: inputRef,
    type: "file",
    accept: preset.accept.join(","),
    className: "hidden",
    tabIndex: -1,
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      void handleFile(e.target.files?.[0] ?? null);
      e.target.value = "";
    },
  } as const;

  const crop =
    cropping && active
      ? {
          src: active.url,
          fileName: active.name,
          onCancel: () => {
            setCropping(false);
            // Cancelling a new pick keeps the previous result and its original.
            setPending((prev) => {
              if (prev) URL.revokeObjectURL(prev.url);
              return null;
            });
          },
          onConfirm: (cropped: File) => {
            setCropping(false);
            setError(null);
            if (pending) {
              setSource((prev) => {
                if (prev) URL.revokeObjectURL(prev.url);
                return pending;
              });
              setPending(null);
            }
            onPick(cropped);
          },
        }
      : null;

  return {
    preset,
    inputProps,
    crop,
    checking,
    error,
    clearError: () => setError(null),
    /** True once an original is kept, so the crop of the current file can be reopened. */
    canRecrop: source !== null,
    recrop: () => setCropping(true),
    reset,
    openFilePicker: () => inputRef.current?.click(),
    handleDrop,
  };
}

/** Zoom, frame and export of the crop dialog. */
function useImageCrop({ src, fileName, preset, onConfirm }: { src: string; fileName: string; preset: ImagePreset; onConfirm: (file: File) => void }) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [fitZoom, setFitZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [ready, setReady] = useState(false);
  const [natural, setNatural] = useState({ width: 0, height: 0 });
  const [loaded, setLoaded] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [tooSmall, setTooSmall] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setReady(true), OPEN_ANIMATION_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, []);

  const minZoom = preset.allowPadding ? Math.min(1, fitZoom) * PADDING_FIT_RATIO : 1;

  async function confirm() {
    if (!area) return;
    // Zooming in can leave fewer pixels than the server accepts, the transparent margin does not count.
    const visibleWidth = Math.min(area.x + area.width, natural.width) - Math.max(area.x, 0);
    const visibleHeight = Math.min(area.y + area.height, natural.height) - Math.max(area.y, 0);
    const small = Math.min(visibleWidth, visibleHeight) < preset.minSide;
    setTooSmall(small);
    if (small) return;
    setExporting(true);
    setFailed(false);
    try {
      onConfirm(await exportCrop(src, area, preset, fileName));
    } catch (error) {
      console.error("[image-upload] crop export failed", error);
      setFailed(true);
      setExporting(false);
    }
  }

  return {
    ready,
    loaded,
    exporting,
    failed,
    tooSmall,
    canConfirm: !exporting && loaded && area !== null,
    confirm,
    /** The cropper measures its container once at mount, so it waits for the open scale animation of the dialog. */
    onAnimationEnd: (e: { target: EventTarget; currentTarget: EventTarget }) => {
      if (e.target === e.currentTarget) setReady(true);
    },
    /** Frame glued to the largest side of the image, no margin. */
    fitWhole() {
      setCrop({ x: 0, y: 0 });
      setZoom(Math.min(1, fitZoom));
    },
    reset() {
      setCrop({ x: 0, y: 0 });
      setZoom(1);
    },
    zoomIn: () => setZoom((z) => Math.min(MAX_ZOOM, z * ZOOM_STEP)),
    zoomOut: () => setZoom((z) => Math.max(minZoom, z / ZOOM_STEP)),
    /** The slider is logarithmic, so each step feels the same at any zoom. */
    slider: {
      min: Math.log(minZoom),
      max: Math.log(MAX_ZOOM),
      step: 0.01,
      value: Math.log(Math.min(MAX_ZOOM, Math.max(zoom, minZoom))),
      onChange: (value: number) => setZoom(Math.exp(value)),
    },
    /** Props of the `react-easy-crop` component. */
    cropperProps: {
      image: src,
      crop,
      zoom,
      aspect: preset.aspect,
      minZoom,
      maxZoom: MAX_ZOOM,
      restrictPosition: !preset.allowPadding,
      objectFit: "contain" as const,
      showGrid: true,
      onCropChange: setCrop,
      onZoomChange: (next: number) => {
        setZoom(next);
        setTooSmall(false);
      },
      onCropComplete: (_: Area, pixels: Area) => setArea(pixels),
      onMediaLoaded: (media: { naturalWidth: number; naturalHeight: number }) => {
        setNatural({ width: media.naturalWidth, height: media.naturalHeight });
        const imageRatio = media.naturalWidth / media.naturalHeight;
        setFitZoom(Math.min(imageRatio / preset.aspect, preset.aspect / imageRatio));
        setLoaded(true);
      },
    },
  };
}

/** Object URL of the chosen file, with a flag raised when the browser cannot show it. */
function useFilePreview(file: File | null) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!file) {
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(file);
    setUrl(next);
    setFailed(false);
    return () => URL.revokeObjectURL(next);
  }, [file]);

  return { url, failed, onError: () => setFailed(true) };
}

export { useImagePickerState, useImageCrop, useFilePreview };
