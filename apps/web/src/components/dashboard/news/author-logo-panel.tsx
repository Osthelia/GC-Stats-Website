/**
 * GC-Stats - author-logo-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { AdminImageUploadField } from "@/components/admin/admin-image-upload";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { OrgLogoTile } from "@/components/dashboard/org-logo";
import { uploadMyAuthorLogo, deleteMyAuthorLogo } from "@/actions/dashboard-author";

/** Mirrors DashboardLogoPanel (organization logo), same one-current-image simplicity, just for the personal byline photo. */
export function AuthorLogoPanel({
  displayName,
  logoId: initialLogoId,
  logoUrl: initialLogoUrl,
  canEdit,
}: {
  displayName: string;
  logoId: string | null;
  logoUrl: string | null;
  canEdit: boolean;
}) {
  const t = useTranslations("dashboard.author");
  const router = useRouter();
  const [logoId, setLogoId] = useState(initialLogoId);
  const [logoUrl, setLogoUrl] = useState(initialLogoUrl);
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  function handleUpload() {
    setError(null);
    if (!file) {
      setError("empty");
      return;
    }

    const formData = new FormData();
    formData.set("file", file);

    startTransition(async () => {
      const result = await uploadMyAuthorLogo(formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOpen(false);
      setFile(null);
      toast.success(t("logoUploadSuccess"));
      router.refresh();
    });
  }

  function handleRemove() {
    if (!logoId) return;
    startTransition(async () => {
      const result = await deleteMyAuthorLogo(logoId);
      setConfirmRemove(false);
      if (!result.ok) {
        toast.error(t("logoDeleteError"));
        return;
      }
      setLogoId(null);
      setLogoUrl(null);
      toast.success(t("logoDeleteSuccess"));
    });
  }

  return (
    <AdminSectionCard title={t("logoTitle")} contentClassName="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <OrgLogoTile name={displayName} logoUrl={logoUrl} className="size-14 text-lg" />
        {!logoUrl && <p className="text-xs text-muted-foreground">{t("logoNoneYet")}</p>}
      </div>

      {canEdit && (
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
            {logoUrl ? t("logoReplaceButton") : t("logoUploadButton")}
          </Button>
          {logoUrl && (
            <Button variant="ghost" size="sm" disabled={isPending} onClick={() => setConfirmRemove(true)} className="text-destructive hover:text-destructive">
              {t("logoDeleteButton")}
            </Button>
          )}
        </div>
      )}

      <AdminFormDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setError(null);
            setFile(null);
          }
        }}
        title={logoUrl ? t("logoReplaceButton") : t("logoUploadButton")}
        description={t("subtitle")}
        submitLabel={t("save")}
        cancelLabel={t("cancel")}
        onSubmit={handleUpload}
        pending={isPending}
      >
        <AdminField label={t("logoUploadFileLabel")} htmlFor="author-logo-file" required>
          <AdminImageUploadField
            id="author-logo-file"
            preset="logo"
            file={file}
            onChange={setFile}
            error={error ? t(`error.${error}` as "error.empty") : undefined}
            disabled={isPending}
          />
        </AdminField>
      </AdminFormDialog>

      <AdminConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title={t("confirmTitle")}
        description={t("logoDeleteConfirm")}
        confirmLabel={t("logoDeleteButton")}
        cancelLabel={t("cancel")}
        onConfirm={handleRemove}
        pending={isPending}
        destructive
      />
    </AdminSectionCard>
  );
}
