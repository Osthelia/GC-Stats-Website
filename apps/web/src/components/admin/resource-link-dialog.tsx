/**
 * GC-Stats - resource-link-dialog
 *
 * Create or edit a resource link. Mounted only while open.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormField } from "@/components/admin/form-field";
import { ImageUploadField } from "@/components/forms/image-upload-field";
import { ResourceImage, RESOURCE_ICON_COMPONENTS } from "@/components/site/resource-image";
import { saveResourceLink, uploadResourceImage, type ResourceFieldErrors } from "@/actions/admin-resources";
import {
  RESOURCE_KEPT_TERMS,
  RESOURCE_SOCIAL_ICONS,
  RESOURCE_STANDARD_ICONS,
  stripKeepMarks,
  type ResourceCategoryRow,
  type ResourceIconKey,
  type ResourceLinkRow,
} from "@/lib/resources";
import { cn } from "@/lib/utils";
import { useGame } from "@/lib/use-game";

// Brand names, the same in every language.
const SOCIAL_NAMES: Record<(typeof RESOURCE_SOCIAL_ICONS)[number], string> = {
  discord: "Discord",
  x: "X",
  twitch: "Twitch",
  youtube: "YouTube",
  instagram: "Instagram",
  tiktok: "TikTok",
  kick: "Kick",
  bilibili: "Bilibili",
  weibo: "Weibo",
};

export function ResourceLinkDialog({
  link,
  categoryId,
  categories,
  onClose,
}: {
  link: ResourceLinkRow | null;
  categoryId: number;
  categories: ResourceCategoryRow[];
  onClose: () => void;
}) {
  const t = useTranslations("admin.resources");
  const game = useGame();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isUploading, startUpload] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<ResourceFieldErrors>({});
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    categoryId: String(categoryId),
    titleEn: link?.titleEn ?? "",
    descriptionEn: link?.descriptionEn ?? "",
    url: link?.url ?? "",
    imageUrl: link?.imageUrl ?? "",
    icon: link?.icon ?? "",
    order: String(link?.order ?? 0),
  });

  const set = (key: keyof typeof form, value: string) => setForm((prev) => ({ ...prev, [key]: value }));
  const err = (field: keyof ResourceFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);
  const categoryItems = Object.fromEntries(categories.map((c) => [String(c.id), stripKeepMarks(c.titleEn)]));

  // A link shows an image or a predefined icon, picking one drops the other.
  const setImageUrl = (imageUrl: string) => setForm((prev) => ({ ...prev, imageUrl, icon: imageUrl ? "" : prev.icon }));

  function selectIcon(icon: string) {
    setUploadFile(null);
    setForm((prev) => ({ ...prev, icon, imageUrl: icon ? "" : prev.imageUrl }));
  }

  const iconButton = (key: ResourceIconKey, label: string) => {
    const Icon = RESOURCE_ICON_COMPONENTS[key];
    return (
      <button
        key={key}
        type="button"
        title={label}
        aria-label={label}
        aria-pressed={form.icon === key}
        onClick={() => selectIcon(form.icon === key ? "" : key)}
        className={cn(
          "flex size-9 cursor-pointer items-center justify-center rounded-md border transition-all active:scale-90",
          form.icon === key ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        <Icon className="size-4" />
      </button>
    );
  };

  function handleUpload() {
    if (!uploadFile) return;
    setUploadError(null);
    const formData = new FormData();
    formData.set("file", uploadFile);
    startUpload(async () => {
      const result = await uploadResourceImage(game, formData);
      if (!result.ok) {
        setUploadError(t(`error.${result.error}`));
        return;
      }
      setImageUrl(result.url);
      setUploadFile(null);
      toast.success(t("uploadSuccess"));
    });
  }

  function handleSubmit() {
    setFieldErrors({});
    startTransition(async () => {
      const result = await saveResourceLink(game, link?.id ?? null, form);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      onClose();
      router.refresh();
      toast.success(t("saveSuccess"));
    });
  }

  return (
    <Dialog open onOpenChange={(next) => !next && !isPending && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{link ? t("editLink") : t("createLink")}</DialogTitle>
          <DialogDescription>{t("dialogDescription")}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-2">
          <FormField label={t("fieldCategory")} htmlFor="rl-category" required error={err("categoryId")}>
            <Select items={categoryItems} value={form.categoryId} onValueChange={(v) => set("categoryId", v ?? "")}>
              <SelectTrigger id="rl-category" className="w-full" aria-invalid={!!fieldErrors.categoryId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={String(c.id)}>
                    {stripKeepMarks(c.titleEn)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>

          <FormField label={t("fieldUrl")} htmlFor="rl-url" required error={err("url")}>
            <Input id="rl-url" type="url" value={form.url} onChange={(e) => set("url", e.target.value)} aria-invalid={!!fieldErrors.url} />
          </FormField>

          <div className="flex flex-col gap-4">
            <FormField
              label={t("fieldTitleEn")}
              htmlFor="rl-title-en"
              required
              error={err("titleEn")}
              hint={t("keepHint", { example: "{Challengers}", names: RESOURCE_KEPT_TERMS.join(", ") })}
            >
              <Input id="rl-title-en" value={form.titleEn} onChange={(e) => set("titleEn", e.target.value)} aria-invalid={!!fieldErrors.titleEn} />
            </FormField>
            <FormField
              label={t("fieldDescriptionEn")}
              htmlFor="rl-desc-en"
              error={err("descriptionEn")}
              hint={t("keepHint", { example: "{Challengers}", names: RESOURCE_KEPT_TERMS.join(", ") })}
            >
              <Textarea
                id="rl-desc-en"
                rows={3}
                value={form.descriptionEn}
                onChange={(e) => set("descriptionEn", e.target.value)}
                aria-invalid={!!fieldErrors.descriptionEn}
              />
            </FormField>
          </div>

          <div className="flex items-end gap-3">
            <ResourceImage key={form.imageUrl} src={form.imageUrl || null} icon={form.icon} className="size-9" />
            <FormField label={t("fieldImageUrl")} htmlFor="rl-image-url" error={err("imageUrl")} className="flex-1">
              <Input id="rl-image-url" type="url" value={form.imageUrl} onChange={(e) => setImageUrl(e.target.value)} aria-invalid={!!fieldErrors.imageUrl} />
            </FormField>
          </div>

          <FormField label={t("fieldUpload")} htmlFor="rl-upload">
            <div className="flex flex-col gap-2">
              <ImageUploadField
                id="rl-upload"
                preset="logo"
                file={uploadFile}
                onChange={setUploadFile}
                error={uploadError ?? undefined}
                disabled={isUploading}
              />
              <Button type="button" variant="outline" size="sm" className="self-start" onClick={handleUpload} disabled={isUploading || !uploadFile}>
                {isUploading ? <Loader2 className="size-4 animate-spin" /> : t("uploadButton")}
              </Button>
            </div>
          </FormField>

          <FormField label={t("fieldIcon")} htmlFor="rl-icon" error={err("icon")} hint={t("iconHint")}>
            <div id="rl-icon" className="flex flex-col gap-2">
              <span className="text-xs text-muted-foreground">{t("iconGroupSocial")}</span>
              <div className="flex flex-wrap gap-1.5">{RESOURCE_SOCIAL_ICONS.map((key) => iconButton(key, SOCIAL_NAMES[key]))}</div>
              <span className="text-xs text-muted-foreground">{t("iconGroupStandard")}</span>
              <div className="flex flex-wrap gap-1.5">{RESOURCE_STANDARD_ICONS.map((key) => iconButton(key, t(`icon.${key}`)))}</div>
            </div>
          </FormField>

          <FormField label={t("fieldOrder")} htmlFor="rl-order" error={err("order")}>
            <Input id="rl-order" type="number" min="0" value={form.order} onChange={(e) => set("order", e.target.value)} aria-invalid={!!fieldErrors.order} />
          </FormField>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            {t("cancel")}
          </Button>
          <Button onClick={handleSubmit} disabled={isPending || isUploading}>
            {isPending && <Loader2 className="size-4 animate-spin" />}
            {isPending ? t("saving") : t("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
