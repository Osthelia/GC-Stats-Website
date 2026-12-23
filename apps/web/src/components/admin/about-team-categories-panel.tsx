/**
 * GC-Stats - about-team-categories-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PlusIcon } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { AboutTeamCategoryDialog } from "@/components/admin/about-team-category-dialog";
import { deleteAboutTeamCategory } from "@/actions/admin-about-team";
import type { AboutTeamCategoryRow } from "@/lib/admin-about-team";

/** Categories the about page groups its team members under. */
export function AboutTeamCategoriesPanel({ categories, canManage }: { categories: AboutTeamCategoryRow[]; canManage: boolean }) {
  const t = useTranslations("admin.about.team.categories");
  const router = useRouter();
  const [editing, setEditing] = useState<AboutTeamCategoryRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<AboutTeamCategoryRow | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleDelete() {
    if (!deleting) return;
    const category = deleting;
    startTransition(async () => {
      const result = await deleteAboutTeamCategory(category.id);
      setDeleting(null);
      if (!result.ok) {
        toast.error(t(`error.${result.error}`));
        return;
      }
      router.refresh();
      toast.success(t("deleteSuccess"));
    });
  }

  return (
    <AdminSectionCard
      title={t("heading")}
      actions={
        canManage ? (
          <Button variant="outline" size="sm" onClick={() => setCreating(true)}>
            <PlusIcon />
            {t("createButton")}
          </Button>
        ) : undefined
      }
    >
      {categories.length === 0 && <p className="text-sm text-muted-foreground">{t("empty")}</p>}

      {categories.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {categories.map((category) => (
            <Badge key={category.id} variant="outline" className="h-auto gap-1 py-1 pr-1 pl-2.5">
              <span>{category.label.fr || category.key}</span>
              {canManage && (
                <span className="flex items-center gap-0.5">
                  <Button variant="ghost" size="xs" onClick={() => setEditing(category)}>
                    {t("editButton")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    disabled={isPending}
                    onClick={() => setDeleting(category)}
                    className="text-destructive hover:text-destructive"
                  >
                    {t("deleteButton")}
                  </Button>
                </span>
              )}
            </Badge>
          ))}
        </div>
      )}

      <AdminConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteButton")}
        description={deleting ? t("deleteConfirm", { key: deleting.key }) : undefined}
        confirmLabel={t("deleteButton")}
        cancelLabel={t("cancel")}
        onConfirm={handleDelete}
        pending={isPending}
        destructive
      />

      <AboutTeamCategoryDialog category={editing} open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} />
      <AboutTeamCategoryDialog category={null} open={creating} onOpenChange={setCreating} />
    </AdminSectionCard>
  );
}
