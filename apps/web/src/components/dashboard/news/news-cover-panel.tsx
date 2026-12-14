/**
 * GC-Stats - news-cover-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { StarIcon, Trash2Icon, UploadIcon } from "lucide-react";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { ImageConstraints } from "@/components/forms/image-upload-field";
import { useImagePicker } from "@/components/forms/use-image-picker";
import { cn } from "@/lib/utils";
import { formatLabel } from "@/lib/image-upload";
import { uploadDashboardNewsImage, setDashboardNewsCover, deleteDashboardNewsImage } from "@/actions/dashboard-news";
import { useGame } from "@/lib/use-game";

export type NewsCoverImage = { id: string; url: string };

export function NewsCoverPanel({
  organizationId,
  newsId,
  images,
  coverUrl,
  onImagesChange,
  onCoverChange,
}: {
  organizationId: number | null;
  newsId: number;
  images: NewsCoverImage[];
  coverUrl: string | null;
  onImagesChange: (images: NewsCoverImage[]) => void;
  onCoverChange: (url: string | null) => void;
}) {
  const game = useGame();
  const t = useTranslations("dashboard.news.editor");
  const tImage = useTranslations("imageUpload");
  const [isPending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  function handleUpload(file: File) {
    const formData = new FormData();
    formData.append("file", file);

    startTransition(async () => {
      const result = await uploadDashboardNewsImage(game, organizationId, newsId, formData);
      if (!result.ok) {
        toast.error(t(`error.${result.error}`));
        return;
      }
      onImagesChange([...images, { id: result.id, url: result.url }]);
    });
  }

  const picker = useImagePicker({ preset: "cover", onPick: handleUpload });

  function handleSetCover(imageId: string, url: string) {
    setBusyId(imageId);
    startTransition(async () => {
      const result = await setDashboardNewsCover(game, organizationId, newsId, imageId);
      setBusyId(null);
      if (!result.ok) {
        toast.error(t("error.notFound"));
        return;
      }
      onCoverChange(url);
    });
  }

  function handleDelete(imageId: string) {
    setBusyId(imageId);
    startTransition(async () => {
      const result = await deleteDashboardNewsImage(game, organizationId, newsId, imageId);
      setBusyId(null);
      setConfirmDeleteId(null);
      if (!result.ok) {
        toast.error(t("error.notFound"));
        return;
      }
      onImagesChange(images.filter((img) => img.id !== imageId));
      if (images.find((img) => img.id === imageId)?.url === coverUrl) onCoverChange(null);
    });
  }

  return (
    <AdminSectionCard
      title={
        <span className="flex items-center gap-1.5">
          {t("sectionCover")}
          <AdminInfoHint>{t("coverUploadHint")}</AdminInfoHint>
        </span>
      }
      contentClassName="flex flex-col gap-3"
    >
      {images.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("coverNoneYet")}</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {images.map((img) => {
            const isCover = img.url === coverUrl;
            const busy = busyId === img.id;
            return (
              <div key={img.id} className={cn("group relative overflow-hidden rounded-xl border", isCover && "border-primary ring-2 ring-primary/30")}>
                <div className="relative aspect-video w-full bg-muted">
                  <Image src={img.url} alt="" fill sizes="200px" className="object-cover" unoptimized />
                </div>
                {isCover && (
                  <Badge className="absolute top-1 left-1 bg-primary text-primary-foreground">
                    <StarIcon className="fill-current" />
                    {t("coverIsCoverBadge")}
                  </Badge>
                )}
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-black/60 p-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                  {!isCover && (
                    <Button
                      variant="secondary"
                      size="icon-sm"
                      aria-label={t("coverSetAsCoverButton")}
                      title={t("coverSetAsCoverButton")}
                      disabled={busy}
                      onClick={() => handleSetCover(img.id, img.url)}
                    >
                      {busy ? <Spinner /> : <StarIcon />}
                    </Button>
                  )}
                  <Button
                    variant="destructive"
                    size="icon-sm"
                    aria-label={t("coverDeleteButton")}
                    title={t("coverDeleteButton")}
                    disabled={busy}
                    onClick={() => setConfirmDeleteId(img.id)}
                    className="ml-auto"
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {picker.element}
      <Button type="button" variant="outline" size="sm" disabled={isPending || picker.checking} onClick={picker.openFilePicker} className="w-fit">
        {isPending || picker.checking ? <Spinner /> : <UploadIcon />}
        {t("coverUploadButton")}
      </Button>
      {picker.error && (
        <p role="alert" className="text-xs text-destructive">
          {tImage(`error.${picker.error}`, { max: picker.preset.maxMb, min: picker.preset.minSide, formats: picker.preset.accept.map(formatLabel).join(", ") })}
        </p>
      )}
      <ImageConstraints preset="cover" />

      <AdminConfirmDialog
        open={confirmDeleteId !== null}
        onOpenChange={(open) => !open && setConfirmDeleteId(null)}
        title={t("coverDeleteTitle")}
        description={t("coverDeleteConfirm")}
        confirmLabel={t("coverDeleteButton")}
        cancelLabel={t("coverDeleteCancel")}
        onConfirm={() => confirmDeleteId !== null && handleDelete(confirmDeleteId)}
        pending={isPending}
        destructive
      />
    </AdminSectionCard>
  );
}
