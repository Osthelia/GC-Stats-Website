/**
 * GC-Stats - about-projects-panel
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import { AboutProjectDialog } from "@/components/admin/about-project-dialog";
import { AboutProjectLogo } from "@/components/admin/about-project-logo";
import { deleteAboutProject } from "@/actions/admin-about";
import type { AboutProjectRow } from "@/lib/admin-about";

/** Table of the projects shown on the public about page. */
export function AboutProjectsPanel({ projects, canManage }: { projects: AboutProjectRow[]; canManage: boolean }) {
  const t = useTranslations("admin.about.projects");
  const router = useRouter();
  const [editing, setEditing] = useState<AboutProjectRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<AboutProjectRow | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleDelete() {
    if (!deleting) return;
    const project = deleting;
    startTransition(async () => {
      const result = await deleteAboutProject(project.id);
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
    <div className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold tracking-tight">{t("heading")}</h2>

      <AdminTableCard
        actions={
          canManage ? (
            <Button onClick={() => setCreating(true)}>
              <PlusIcon />
              {t("createButton")}
            </Button>
          ) : undefined
        }
      >
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead>{t("columnName")}</TableHead>
              <TableHead>{t("columnType")}</TableHead>
              <TableHead>{t("columnStatus")}</TableHead>
              <TableHead className="text-right" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {projects.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                  {t("empty")}
                </TableCell>
              </TableRow>
            )}
            {projects.map((project) => (
              <TableRow key={project.id}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <AboutProjectLogo src={project.logoUrl} alt={project.name} />
                    <span className="font-medium">{project.name}</span>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant="outline">{project.type}</Badge>
                </TableCell>
                <TableCell>
                  <ActiveStatusBadge active={project.isActive} activeLabel={t("statusActive")} inactiveLabel={t("statusInactive")} />
                </TableCell>
                <TableCell className="text-right">
                  {canManage && (
                    <div className="flex justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => setEditing(project)}>
                        {t("editButton")}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isPending}
                        onClick={() => setDeleting(project)}
                        className="text-destructive hover:text-destructive"
                      >
                        {t("deleteButton")}
                      </Button>
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminTableCard>

      <AdminConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteButton")}
        description={deleting ? t("deleteConfirm", { name: deleting.name }) : undefined}
        confirmLabel={t("deleteButton")}
        cancelLabel={t("cancel")}
        onConfirm={handleDelete}
        pending={isPending}
        destructive
      />

      <AboutProjectDialog project={editing} open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} />
      <AboutProjectDialog project={null} open={creating} onOpenChange={setCreating} />
    </div>
  );
}
