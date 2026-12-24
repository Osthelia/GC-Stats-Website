/**
 * GC-Stats - resources-panel
 *
 * Categories and their links, with create, edit and delete.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Card } from "@osthelia/dashboard-ui/components/card";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { ResourceCategoryDialog } from "@/components/admin/resource-category-dialog";
import { ResourceLinkDialog } from "@/components/admin/resource-link-dialog";
import { ResourceImage } from "@/components/site/resource-image";
import { deleteResourceCategory, deleteResourceLink, type DeleteResourceResult } from "@/actions/admin-resources";
import { stripKeepMarks, type ResourceCategoryRow, type ResourceLinkRow, type ResourceText } from "@/lib/resources";
import { routing } from "@/i18n/routing";
import { useGame } from "@/lib/use-game";

export function ResourcesPanel({ categories, canManage }: { categories: ResourceCategoryRow[]; canManage: boolean }) {
  const t = useTranslations("admin.resources");
  const game = useGame();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  // null: closed. A dialog without its row is a creation.
  const [categoryDialog, setCategoryDialog] = useState<{ category: ResourceCategoryRow | null } | null>(null);
  const [linkDialog, setLinkDialog] = useState<{ link: ResourceLinkRow | null; categoryId: number } | null>(null);
  const [deleting, setDeleting] = useState<{ message: string; action: () => Promise<DeleteResourceResult> } | null>(null);

  function handleDelete() {
    if (!deleting) return;
    const { action } = deleting;
    startTransition(async () => {
      const result = await action();
      setDeleting(null);
      if (!result.ok) {
        toast.error(t(`error.${result.error}`));
        return;
      }
      router.refresh();
      toast.success(t("deleteSuccess"));
    });
  }

  /** Languages available for an entry, English included. */
  const languages = (entry: ResourceText) => routing.locales.filter((locale) => locale === "en" || entry.translations[locale]?.title).length;

  const actions = (onEdit: () => void, onDelete: () => void) =>
    canManage && (
      <div className="flex shrink-0 gap-2">
        <Button variant="outline" size="icon-sm" aria-label={t("editButton")} title={t("editButton")} onClick={onEdit}>
          <PencilIcon />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={t("deleteButton")}
          title={t("deleteButton")}
          disabled={isPending}
          onClick={onDelete}
          className="text-destructive hover:text-destructive"
        >
          <Trash2Icon />
        </Button>
      </div>
    );

  const badge = (entry: ResourceText) => <Badge variant="outline">{t("languages", { count: languages(entry), total: routing.locales.length })}</Badge>;

  return (
    <div className="flex flex-col gap-4">
      {canManage && (
        <Button className="self-end" onClick={() => setCategoryDialog({ category: null })}>
          <PlusIcon />
          {t("createCategory")}
        </Button>
      )}

      {categories.length === 0 && <Card className="items-center px-6 text-sm text-muted-foreground">{t("empty")}</Card>}

      {categories.map((category) => (
        <AdminSectionCard
          key={category.id}
          flush
          title={stripKeepMarks(category.titleEn)}
          actions={
            <>
              {badge(category)}
              {canManage && (
                <Button size="sm" onClick={() => setLinkDialog({ link: null, categoryId: category.id })}>
                  <PlusIcon />
                  {t("createLink")}
                </Button>
              )}
              {actions(
                () => setCategoryDialog({ category }),
                () =>
                  setDeleting({
                    message: t("deleteCategoryConfirm", { name: stripKeepMarks(category.titleEn) }),
                    action: () => deleteResourceCategory(game, category.id),
                  }),
              )}
            </>
          }
        >
          <div className="divide-y border-t">
            {category.links.length === 0 && <p className="px-6 py-6 text-center text-sm text-muted-foreground">{t("emptyCategory")}</p>}

            {category.links.map((link) => (
              <div key={link.id} className="flex flex-wrap items-center gap-3 px-6 py-3">
                <ResourceImage src={link.imageUrl} icon={link.icon} className="size-10" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{stripKeepMarks(link.titleEn)}</p>
                  <p className="truncate text-xs text-muted-foreground">{link.url}</p>
                </div>
                {badge(link)}
                {actions(
                  () => setLinkDialog({ link, categoryId: category.id }),
                  () =>
                    setDeleting({
                      message: t("deleteLinkConfirm", { name: stripKeepMarks(link.titleEn) }),
                      action: () => deleteResourceLink(game, link.id),
                    }),
                )}
              </div>
            ))}
          </div>
        </AdminSectionCard>
      ))}

      <AdminConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteButton")}
        description={deleting?.message}
        confirmLabel={t("deleteButton")}
        cancelLabel={t("cancel")}
        onConfirm={handleDelete}
        pending={isPending}
        destructive
      />

      {categoryDialog && <ResourceCategoryDialog category={categoryDialog.category} onClose={() => setCategoryDialog(null)} />}
      {linkDialog && (
        <ResourceLinkDialog link={linkDialog.link} categoryId={linkDialog.categoryId} categories={categories} onClose={() => setLinkDialog(null)} />
      )}
    </div>
  );
}
