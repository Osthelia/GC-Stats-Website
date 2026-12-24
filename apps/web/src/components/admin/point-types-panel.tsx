/**
 * GC-Stats - point-types-panel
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
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { DataTable, SortHeader, type ColumnDef } from "@osthelia/dashboard-ui/components/data-table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@osthelia/dashboard-ui/components/alert-dialog";
import { PointTypeDialog } from "@/components/admin/point-type-dialog";
import { AdminEntityLogo } from "@/components/admin/admin-entity-logo";
import { PointAdjustmentsDialog } from "@/components/admin/point-adjustments-dialog";
import { deletePointType } from "@/actions/admin-point-types";
import type { AdminPointTypeRow } from "@/lib/admin-point-types";
import type { AdminLogoEntry } from "@/lib/admin-logos";
import { useGame } from "@/lib/use-game";

type PointTypeValidity = "active" | "upcoming" | "expired";

const VALIDITY_VARIANTS: Record<PointTypeValidity, "success" | "info" | "secondary"> = { active: "success", upcoming: "info", expired: "secondary" };

// Derived from start/end date, not stored: a point type has no status column of its own.
function pointTypeValidity(pointType: AdminPointTypeRow): PointTypeValidity {
  const today = new Date().toISOString().slice(0, 10);
  if (today < pointType.startDate.slice(0, 10)) return "upcoming";
  if (today > pointType.endDate.slice(0, 10)) return "expired";
  return "active";
}

export function PointTypesPanel({
  pointTypes,
  logos,
  logoUrls,
  canManage,
}: {
  pointTypes: AdminPointTypeRow[];
  logos: Record<number, AdminLogoEntry[]>;
  /** Current thumbnail of each point type, resolved on the server. */
  logoUrls: Record<number, string | null>;
  canManage: boolean;
}) {
  const game = useGame();
  const t = useTranslations("admin.pointTypes");
  const locale = useLocale();
  const router = useRouter();
  const validityLabels: Record<PointTypeValidity, string> = { active: t("statusActive"), upcoming: t("statusUpcoming"), expired: t("statusExpired") };
  const [editing, setEditing] = useState<AdminPointTypeRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<AdminPointTypeRow | null>(null);
  const [adjusting, setAdjusting] = useState<AdminPointTypeRow | null>(null);
  const [isPending, startTransition] = useTransition();

  // Calendar dates (no time, no timezone), so no timezone aware <FormattedDate>.
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", year: "numeric" }), [locale]);
  const formatDate = (value: string) => dateFormat.format(new Date(`${value.slice(0, 10)}T00:00:00`));

  function handleDelete() {
    if (!deleting) return;
    const target = deleting;
    startTransition(async () => {
      const result = await deletePointType(game, target.id);
      setDeleting(null);
      if (!result.ok) {
        toast.error(t("error.notFound"));
        return;
      }
      router.refresh();
      toast.success(t("deleteSuccess"));
    });
  }

  const columns = useMemo<ColumnDef<AdminPointTypeRow>[]>(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => <SortHeader column={column}>{t("columnName")}</SortHeader>,
        cell: ({ row }) => (
          <span className="flex items-center gap-2 font-medium">
            <AdminEntityLogo src={logoUrls[row.original.id] ?? null} alt={row.original.name} sizeClassName="size-7" />
            {row.original.name}
          </span>
        ),
      },
      {
        accessorKey: "startDate",
        header: ({ column }) => <SortHeader column={column}>{t("columnStartDate")}</SortHeader>,
        cell: ({ row }) => formatDate(row.original.startDate),
      },
      {
        accessorKey: "endDate",
        header: ({ column }) => <SortHeader column={column}>{t("columnEndDate")}</SortHeader>,
        cell: ({ row }) => formatDate(row.original.endDate),
      },
      {
        id: "status",
        header: t("columnStatus"),
        enableSorting: false,
        cell: ({ row }) => {
          const validity = pointTypeValidity(row.original);
          return <Badge variant={VALIDITY_VARIANTS[validity]}>{validityLabels[validity]}</Badge>;
        },
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setAdjusting(row.original)}>
              {t("adjustmentsButton")}
            </Button>
            {canManage && (
              <>
                <Button variant="outline" size="sm" onClick={() => setEditing(row.original)}>
                  {t("editButton")}
                </Button>
                <Button variant="outline" size="sm" onClick={() => setDeleting(row.original)} className="text-destructive hover:text-destructive">
                  {t("deleteButton")}
                </Button>
              </>
            )}
          </div>
        ),
      },
    ],
    // formatDate and validityLabels only change with the locale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canManage, locale, logoUrls, t],
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">{t("heading")}</h2>
        {canManage && <Button onClick={() => setCreating(true)}>{t("createButton")}</Button>}
      </div>

      <DataTable
        columns={columns}
        data={pointTypes}
        getRowId={(row) => String(row.id)}
        empty={t("empty")}
        initialSorting={[{ id: "name", desc: false }]}
        toolbar={(table) => (
          <Input
            value={(table.getState().globalFilter as string) ?? ""}
            onChange={(e) => table.setGlobalFilter(e.target.value)}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
            className="max-w-64"
          />
        )}
      />

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && !isPending && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteButton")}</AlertDialogTitle>
            <AlertDialogDescription>{deleting ? t("deleteConfirm", { name: deleting.name }) : ""}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={isPending}
              onClick={(e) => {
                e.preventDefault();
                handleDelete();
              }}
            >
              {t("deleteButton")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PointTypeDialog
        pointType={editing}
        logoEntries={editing ? logos[editing.id] : undefined}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      />
      <PointAdjustmentsDialog pointType={adjusting} open={adjusting !== null} onOpenChange={(open) => !open && setAdjusting(null)} canManage={canManage} />
      <PointTypeDialog pointType={null} open={creating} onOpenChange={setCreating} />
    </div>
  );
}
