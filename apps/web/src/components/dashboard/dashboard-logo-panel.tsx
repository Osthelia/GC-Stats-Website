/**
 * GC-Stats - dashboard-logo-panel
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
import { Trash2Icon, UploadIcon } from "lucide-react";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { AdminImageUploadField } from "@/components/admin/admin-image-upload";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { OrgLogoTile } from "@/components/dashboard/org-logo";
import { uploadDashboardOrganizationLogo, deleteDashboardOrganizationLogo } from "@/actions/dashboard-organizations";
import type { AdminLogoEntry } from "@/lib/admin-logos";

const NO_THEME = "__none__";

/**
 * Deliberately simpler than the admin EntityLogoPanel (no dated history,
 * always the current logo for a given theme), an organization's own team
 * just needs to set or replace its light/dark logo. Full history management
 * stays /admin-only.
 */
export function DashboardLogoPanel({
  organizationId,
  displayName,
  entries: initialEntries,
  canEdit,
}: {
  organizationId: number;
  displayName: string;
  entries: AdminLogoEntry[];
  canEdit: boolean;
}) {
  const t = useTranslations("dashboard.profile");
  const router = useRouter();
  const [entries, setEntries] = useState(initialEntries);
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState(NO_THEME);
  const [error, setError] = useState<string | null>(null);
  const [removeConfirm, setRemoveConfirm] = useState<AdminLogoEntry | null>(null);
  const [file, setFile] = useState<File | null>(null);

  // Mirrors EntityLogoPanel's inline selection (not the currentLogo() helper from lib/admin-logos,
  // which also imports the db client: importing it here would pull server-only code into this client bundle).
  const neutral = entries.find((e) => e.isOngoing && e.isVisible && !e.theme) ?? null;
  const lightEntry = entries.find((e) => e.isOngoing && e.isVisible && e.theme === "light") ?? null;
  const darkEntry = entries.find((e) => e.isOngoing && e.isVisible && e.theme === "dark") ?? null;
  const light = lightEntry ?? neutral;
  const dark = darkEntry ?? neutral;
  const hasAny = light !== null || dark !== null;

  function handleUpload() {
    setError(null);
    if (!file) {
      setError("required");
      return;
    }

    const formData = new FormData();
    formData.set("file", file);
    formData.set("theme", theme === NO_THEME ? "" : theme);

    startTransition(async () => {
      const result = await uploadDashboardOrganizationLogo(organizationId, formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOpen(false);
      setTheme(NO_THEME);
      setFile(null);
      toast.success(t("logoUploadSuccess"));
      router.refresh();
    });
  }

  function confirmRemove() {
    const entry = removeConfirm;
    if (!entry) return;
    setRemoveConfirm(null);
    startTransition(async () => {
      const result = await deleteDashboardOrganizationLogo(organizationId, entry.id);
      if (!result.ok) {
        toast.error(t("logoDeleteError"));
        return;
      }
      setEntries((prev) => prev.filter((e) => e.id !== entry.id));
      toast.success(t("logoDeleteSuccess"));
    });
  }

  return (
    <AdminSectionCard title={t("logoTitle")} contentClassName="flex flex-col gap-4">
      <div className="flex flex-wrap gap-6">
        {[
          { key: "light", label: t("logoLightLabel"), shown: light, own: lightEntry, tile: "bg-white" },
          { key: "dark", label: t("logoDarkLabel"), shown: dark, own: darkEntry, tile: "bg-neutral-900" },
        ].map(({ key, label, shown, own, tile }) => (
          <div key={key} className="flex items-center gap-3">
            <OrgLogoTile name={displayName} logoUrl={shown?.thumbnailUrl ?? null} className={`size-14 rounded-xl border border-border/60 text-lg ${tile}`} />
            <div className="flex flex-col items-start gap-1">
              <span className="text-xs font-medium text-muted-foreground">{label}</span>
              {canEdit && own && (
                <Button
                  variant="ghost"
                  size="xs"
                  disabled={isPending}
                  onClick={() => setRemoveConfirm(own)}
                  className="text-destructive hover:text-destructive"
                >
                  <Trash2Icon />
                  {t("logoDeleteButton")}
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
      {!hasAny && <p className="text-sm text-muted-foreground">{t("logoNoneYet")}</p>}

      {canEdit && (
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setOpen(true)}>
            <UploadIcon />
            {hasAny ? t("logoReplaceButton") : t("logoUploadButton")}
          </Button>
          {neutral && !lightEntry && !darkEntry && (
            <Button variant="ghost" disabled={isPending} onClick={() => setRemoveConfirm(neutral)} className="text-destructive hover:text-destructive">
              <Trash2Icon />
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
            setTheme(NO_THEME);
            setFile(null);
          }
        }}
        title={t("logoUploadDialogTitle")}
        description={t("logoUploadDialogDescription")}
        submitLabel={isPending ? t("logoUploadSubmitting") : t("logoUploadSubmit")}
        cancelLabel={t("logoUploadCancel")}
        onSubmit={handleUpload}
        pending={isPending}
      >
        <AdminField label={t("logoUploadFileLabel")} htmlFor="dashboard-logo-file" required>
          <AdminImageUploadField
            id="dashboard-logo-file"
            preset="logo"
            file={file}
            onChange={setFile}
            error={error ? t(`error.${error}` as "error.required") : undefined}
            disabled={isPending}
          />
        </AdminField>

        <AdminField label={t("logoUploadThemeLabel")} htmlFor="dashboard-logo-theme">
          <AdminSelectField
            id="dashboard-logo-theme"
            searchable={false}
            value={theme}
            options={[
              { value: NO_THEME, label: t("logoUploadThemeNone") },
              { value: "light", label: t("logoUploadThemeLight") },
              { value: "dark", label: t("logoUploadThemeDark") },
            ]}
            onValueChange={setTheme}
          />
        </AdminField>
      </AdminFormDialog>

      <AdminConfirmDialog
        open={removeConfirm !== null}
        onOpenChange={(next) => !next && setRemoveConfirm(null)}
        title={t("logoDeleteButton")}
        description={t("logoDeleteConfirm")}
        confirmLabel={t("logoDeleteButton")}
        cancelLabel={t("logoUploadCancel")}
        onConfirm={confirmRemove}
        pending={isPending}
        destructive
      />
    </AdminSectionCard>
  );
}
