/**
 * GC-Stats - entity-logo-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { ImageOffIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { DataTable, SortHeader, type ColumnDef } from "@osthelia/dashboard-ui/components/data-table";
import { AdminImageUploadField } from "@/components/admin/admin-image-upload";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { HiddenBadge } from "@/components/admin/hidden-badge";
import {
  uploadEntityLogo,
  updateEntityLogo,
  deleteEntityLogo,
  type LogoConflict,
  type UploadLogoFieldErrors,
  type UpdateLogoFieldErrors,
} from "@/actions/admin-logos";
import type { AdminLogoEntry, LogoEntityType } from "@/lib/admin-logos";
import { cn } from "@/lib/utils";
import { formatCalendarDate } from "@/lib/calendar-date";
import { useGame } from "@/lib/use-game";
import { DateInput } from "@osthelia/dashboard-ui/components/date-input";

const NO_THEME = "none";

/** Every logo needs a fallback: a neutral tile when `src` is missing or fails to load. `version` skips the cached copy of an image replaced at the same URL. */
function LogoImage({ src, alt, className, version }: { src: string | null; alt: string; className?: string; version?: number }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-muted text-muted-foreground", className)}>
        <ImageOffIcon className="size-4" aria-hidden="true" />
      </div>
    );
  }

  const finalSrc = version ? `${src}${src.includes("?") ? "&" : "?"}v=${version}` : src;

  return (
    <img
      src={finalSrc}
      alt={alt}
      className={cn("size-10 shrink-0 rounded-lg border border-border/60 bg-muted/40 object-contain", className)}
      onError={() => setFailed(true)}
    />
  );
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

type LogoForm = { file: File | null; theme: string; from: string; until: string };

/** Shared by team, player, organization and tournament edit pages: same `logos` table and upload flow for every entity type, only the i18n namespace differs. */
export function EntityLogoPanel({
  namespace,
  entityType,
  entityId,
  displayName,
  entries,
  canEdit,
}: {
  namespace: "admin.teams.edit" | "admin.players.edit" | "admin.organizations.edit" | "admin.tournaments.logo" | "admin.pointTypes.logo";
  entityType: LogoEntityType;
  entityId: number;
  displayName: string;
  entries: AdminLogoEntry[];
  canEdit: boolean;
}) {
  const game = useGame();
  const t = useTranslations(namespace);
  const locale = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AdminLogoEntry | null>(null);
  const [deleting, setDeleting] = useState<AdminLogoEntry | null>(null);
  const [form, setForm] = useState<LogoForm>({ file: null, theme: NO_THEME, from: todayIso(), until: "" });
  const [fieldErrors, setFieldErrors] = useState<UploadLogoFieldErrors & UpdateLogoFieldErrors>({});

  const [conflict, setConflict] = useState<LogoConflict | null>(null);
  // Images replaced since the page loaded: same URL, new bytes (see s3.ts's 1h cache-control).
  const [versions, setVersions] = useState<Record<string, number>>({});

  const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", year: "numeric" }), [locale]);
  const formatDate = (value: string | null) => formatCalendarDate(dateFormat, value, "?");

  const set = <K extends keyof LogoForm>(key: K, value: LogoForm[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  function openCreate() {
    setForm({ file: null, theme: NO_THEME, from: todayIso(), until: "" });
    setFieldErrors({});
    setCreating(true);
  }

  function openEdit(entry: AdminLogoEntry) {
    setForm({ file: null, theme: entry.theme ?? NO_THEME, from: entry.since ?? "", until: entry.until ?? "" });
    setFieldErrors({});
    setEditing(entry);
  }

  function buildFormData() {
    const formData = new FormData();
    if (form.file) formData.set("file", form.file);
    formData.set("theme", form.theme === NO_THEME ? "" : form.theme);
    formData.set("from", form.from);
    formData.set("until", form.until);
    return formData;
  }

  function handleSubmit() {
    setFieldErrors({});
    const formData = buildFormData();
    const target = editing;

    startTransition(async () => {
      const result = target ? await updateEntityLogo(game, entityType, target.id, formData) : await uploadEntityLogo(game, entityType, entityId, formData);
      if (!result.ok) {
        setConflict(result.conflict ?? null);
        setFieldErrors(result.fieldErrors);
        return;
      }
      if (target && form.file) setVersions((prev) => ({ ...prev, [target.id]: Date.now() }));
      close();
      router.refresh();
      toast.success(target ? t("logoEditSuccess") : t("logoUploadSuccess"));
    });
  }

  function handleDelete() {
    if (!deleting) return;
    const target = deleting;
    startTransition(async () => {
      const result = await deleteEntityLogo(game, entityType, target.id);
      setDeleting(null);
      if (!result.ok) {
        toast.error(t(`logoDeleteError.${result.error}` as "logoDeleteError.notFound"));
        return;
      }
      router.refresh();
      toast.success(t("logoDeleteSuccess"));
    });
  }

  const sinceLabel = (since: string | null) => (since ? formatDate(since) : t("logoSinceAlways"));

  function err(field: keyof (UploadLogoFieldErrors & UpdateLogoFieldErrors)) {
    const code = fieldErrors[field];
    if (!code) return undefined;
    if (code !== "overlap") return t(`error.${code}`);
    const until = conflict?.until ? formatDate(conflict.until) : t("logoUntilOngoing");
    return t("error.overlap", { since: sinceLabel(conflict?.since ?? null), until });
  }

  const columns = useMemo<ColumnDef<AdminLogoEntry>[]>(
    () => [
      {
        id: "logo",
        header: t("sectionLogo"),
        enableSorting: false,
        cell: ({ row }) => (
          <span className="flex items-center gap-2">
            <LogoImage key={versions[row.original.id]} src={row.original.thumbnailUrl} alt={displayName} version={versions[row.original.id]} />
            {!row.original.isVisible && <HiddenBadge>{t("logoHistoryHidden")}</HiddenBadge>}
          </span>
        ),
      },
      {
        id: "since",
        accessorFn: (entry) => entry.since ?? "",
        header: ({ column }) => <SortHeader column={column}>{t("logoUploadFromLabel")}</SortHeader>,
        cell: ({ row }) => <span className="text-muted-foreground">{sinceLabel(row.original.since)}</span>,
      },
      {
        id: "until",
        accessorFn: (entry) => (entry.isOngoing ? "9999-12-31" : (entry.until ?? "")),
        header: ({ column }) => <SortHeader column={column}>{t("logoUploadUntilLabel")}</SortHeader>,
        cell: ({ row }) => <span className="text-muted-foreground">{row.original.isOngoing ? "-" : formatDate(row.original.until)}</span>,
      },
      {
        id: "theme",
        accessorFn: (entry) => entry.theme ?? "",
        header: t("logoUploadThemeLabel"),
        enableSorting: false,
        cell: ({ row }) =>
          row.original.theme ? (
            <Badge variant={row.original.theme === "dark" ? "info" : "warning"}>
              {row.original.theme === "dark" ? t("logoUploadThemeDark") : t("logoUploadThemeLight")}
            </Badge>
          ) : (
            <span className="text-muted-foreground">-</span>
          ),
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) =>
          canEdit ? (
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => openEdit(row.original)}>
                <PencilIcon />
                {t("logoEditButton")}
              </Button>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={t("logoDeleteButton")}
                title={t("logoDeleteButton")}
                onClick={() => setDeleting(row.original)}
                className="text-destructive hover:text-destructive"
              >
                <Trash2Icon />
              </Button>
            </div>
          ) : null,
      },
    ],
    // formatDate and openEdit only depend on the locale and on state set by the dialogs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canEdit, displayName, locale, t, versions],
  );

  const open = creating || editing !== null;
  const close = () => {
    setCreating(false);
    setEditing(null);
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{t("sectionLogo")}</h2>
        {canEdit && (
          <Button onClick={openCreate}>
            <PlusIcon />
            {t("logoUploadButton")}
          </Button>
        )}
      </div>

      <DataTable columns={columns} data={entries} getRowId={(row) => row.id} empty={t("logoHistoryEmpty")} initialSorting={[{ id: "since", desc: true }]} />

      <AdminFormDialog
        open={open}
        onOpenChange={(next) => !next && close()}
        title={editing ? t("logoEditDialogTitle") : t("logoUploadDialogTitle")}
        description={editing ? t("logoEditDialogDescription") : t("logoUploadDialogDescription")}
        submitLabel={isPending ? t("logoUploadSubmitting") : editing ? t("logoEditSubmit") : t("logoUploadSubmit")}
        cancelLabel={t("logoUploadCancel")}
        onSubmit={handleSubmit}
        pending={isPending}
      >
        <AdminField label={editing ? t("logoEditFileLabel") : t("logoUploadFileLabel")} htmlFor="logo-form-file" required={!editing}>
          {editing && !form.file && (
            <LogoImage key={editing.id} src={editing.thumbnailUrl} alt={displayName} version={versions[editing.id]} className="size-16" />
          )}
          <AdminImageUploadField
            id="logo-form-file"
            preset="logo"
            file={form.file}
            onChange={(file) => set("file", file)}
            error={err("file")}
            disabled={isPending}
          />
        </AdminField>

        <AdminField label={t("logoUploadThemeLabel")} htmlFor="logo-form-theme" error={err("theme")}>
          <AdminSelectField
            id="logo-form-theme"
            searchable={false}
            invalid={!!fieldErrors.theme}
            value={form.theme}
            options={[
              { value: NO_THEME, label: t("logoUploadThemeNone") },
              { value: "light", label: t("logoUploadThemeLight") },
              { value: "dark", label: t("logoUploadThemeDark") },
            ]}
            onValueChange={(next) => set("theme", next)}
          />
        </AdminField>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AdminField label={t("logoUploadFromLabel")} htmlFor="logo-form-from" hint={t("logoUploadFromHint")} error={err("from")}>
            <DateInput id="logo-form-from" value={form.from} onChange={(v) => set("from", v)} aria-invalid={!!fieldErrors.from} />
          </AdminField>
          <AdminField label={t("logoUploadUntilLabel")} htmlFor="logo-form-until" hint={t("logoUploadUntilHint")} error={err("until")}>
            <DateInput id="logo-form-until" value={form.until} onChange={(v) => set("until", v)} aria-invalid={!!fieldErrors.until} />
          </AdminField>
        </div>
      </AdminFormDialog>

      <AdminConfirmDialog
        open={deleting !== null}
        onOpenChange={(next) => !next && setDeleting(null)}
        title={t("confirmTitle")}
        description={t("logoDeleteConfirm")}
        confirmLabel={t("logoDeleteButton")}
        cancelLabel={t("cancel")}
        onConfirm={handleDelete}
        pending={isPending}
        destructive
      />
    </section>
  );
}
