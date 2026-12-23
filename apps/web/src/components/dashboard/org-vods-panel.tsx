/**
 * GC-Stats - org-vods-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Segmented } from "@osthelia/dashboard-ui/components/segmented";
import { DataTable, SortHeader, type ColumnDef } from "@osthelia/dashboard-ui/components/data-table";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import { OrgVodDialog } from "@/components/dashboard/org-vod-dialog";
import { deleteVod } from "@/actions/dashboard-vods";
import type { OrganizationVodRow } from "@/lib/dashboard-vods-data";
import type { NewsLanguageOption } from "@/lib/news-languages";
import { useGame } from "@/lib/use-game";

type TimeFilter = "past" | "all";

/** VODs of the organization, dashboard v2 table with dialogs for every create and edit. */
export function OrgVodsPanel({
  organizationId,
  title,
  hint,
  vods,
  languages,
  canManage,
}: {
  organizationId: number;
  title: string;
  hint: string;
  vods: OrganizationVodRow[];
  languages: NewsLanguageOption[];
  canManage: boolean;
}) {
  const game = useGame();
  const t = useTranslations("dashboard.vods");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState<OrganizationVodRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<OrganizationVodRow | null>(null);
  const [timeFilter, setTimeFilter] = useState<TimeFilter>("past");

  const rows = useMemo(() => {
    if (timeFilter === "all") return vods;
    const nowIso = new Date().toISOString();
    // A match without a known date is never hidden.
    return vods.filter((v) => v.scheduledAt === null || v.scheduledAt < nowIso);
  }, [vods, timeFilter]);

  function confirmDelete() {
    if (!deleting) return;
    const target = deleting;
    startTransition(async () => {
      const result = await deleteVod(game, organizationId, target.id);
      setDeleting(null);
      if (!result.ok) {
        toast.error(t("deleteError"));
        return;
      }
      router.refresh();
      toast.success(t("deleteSuccess"));
    });
  }

  const columns = useMemo<ColumnDef<OrganizationVodRow>[]>(() => {
    const languageName = (code: string) => languages.find((l) => l.code === code)?.name ?? code;
    return [
      {
        accessorKey: "matchLabel",
        header: ({ column }) => <SortHeader column={column}>{t("matchLabel")}</SortHeader>,
        cell: ({ row }) => <span className="font-medium">{row.original.matchLabel}</span>,
      },
      {
        id: "scope",
        accessorFn: (v) => v.mapLabel ?? t("targetWholeMatch"),
        header: ({ column }) => <SortHeader column={column}>{t("scopeLabel")}</SortHeader>,
        cell: ({ row }) => <Badge variant="outline">{row.original.mapLabel ?? t("targetWholeMatch")}</Badge>,
      },
      {
        accessorKey: "tournamentName",
        header: ({ column }) => <SortHeader column={column}>{t("tournamentLabel")}</SortHeader>,
        cell: ({ row }) => <span className="text-muted-foreground">{row.original.tournamentName}</span>,
      },
      {
        id: "scheduledAt",
        accessorFn: (v) => v.scheduledAt ?? "",
        header: ({ column }) => <SortHeader column={column}>{t("dateLabel")}</SortHeader>,
        cell: ({ row }) => (
          <span className="text-muted-foreground">{row.original.scheduledAt ? new Date(row.original.scheduledAt).toLocaleString() : "-"}</span>
        ),
      },
      {
        id: "language",
        accessorFn: (v) => languageName(v.languageCode),
        header: ({ column }) => <SortHeader column={column}>{t("languageLabel")}</SortHeader>,
        cell: ({ row }) => <span className="text-muted-foreground">{languageName(row.original.languageCode)}</span>,
      },
      {
        accessorKey: "url",
        header: t("urlLabel"),
        enableSorting: false,
        cell: ({ row }) => (
          <a
            href={row.original.url}
            target="_blank"
            rel="noopener noreferrer"
            className="block max-w-64 truncate text-muted-foreground hover:text-foreground hover:underline"
          >
            {row.original.url}
          </a>
        ),
      },
      ...(canManage
        ? [
            {
              id: "actions",
              header: "",
              enableSorting: false,
              cell: ({ row }) => (
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => setEditing(row.original)}>
                    <PencilIcon />
                    {t("editButton")}
                  </Button>
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={t("deleteButton")}
                    onClick={() => setDeleting(row.original)}
                    className="text-destructive hover:text-destructive"
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              ),
            } satisfies ColumnDef<OrganizationVodRow>,
          ]
        : []),
    ];
  }, [t, canManage, languages]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-semibold">
          {title}
          <AdminInfoHint>{hint}</AdminInfoHint>
        </h1>
        {canManage && (
          <Button onClick={() => setCreating(true)}>
            <PlusIcon />
            {t("addTitle")}
          </Button>
        )}
      </div>

      {!canManage && <p className="rounded-lg border border-dashed bg-muted/30 px-3 py-2 text-sm text-muted-foreground">{t("readOnlyHint")}</p>}

      <DataTable
        columns={columns}
        data={rows}
        getRowId={(row) => String(row.id)}
        empty={vods.length === 0 ? t("empty") : t("filterEmpty")}
        initialSorting={[{ id: "scheduledAt", desc: true }]}
        toolbar={(table) => (
          <div className="flex flex-wrap items-center gap-3">
            <Input
              value={(table.getState().globalFilter as string) ?? ""}
              onChange={(e) => table.setGlobalFilter(e.target.value)}
              placeholder={t("searchPlaceholder")}
              aria-label={t("searchPlaceholder")}
              className="max-w-64"
            />
            <Segmented
              label={title}
              value={timeFilter}
              onValueChange={setTimeFilter}
              className="ml-auto"
              options={[
                { value: "past", label: t("filterPast") },
                { value: "all", label: t("filterAll") },
              ]}
            />
          </div>
        )}
      />

      <OrgVodDialog
        organizationId={organizationId}
        vod={editing}
        languages={languages}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      />
      <OrgVodDialog organizationId={organizationId} vod={null} languages={languages} open={creating} onOpenChange={setCreating} />

      <AdminConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteButton")}
        description={t("deleteConfirm")}
        confirmLabel={t("deleteButton")}
        cancelLabel={t("cancel")}
        onConfirm={confirmDelete}
        pending={isPending}
        destructive
      />
    </div>
  );
}
