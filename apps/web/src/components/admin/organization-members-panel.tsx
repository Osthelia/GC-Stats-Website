/**
 * GC-Stats - organization-members-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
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
import { CountryFlag } from "@/components/admin/country-flag";
import { OrganizationMemberDialog } from "@/components/admin/organization-member-dialog";
import { deleteOrganizationMembership } from "@/actions/admin-organizations";
import { ORGANIZATION_MEMBER_ROLES } from "@/lib/organization-roles";
import type { AdminOrganizationMember } from "@/lib/admin-organizations";
import { formatCalendarDate } from "@/lib/calendar-date";
import { useGame } from "@/lib/use-game";

type StatusFilter = "all" | "current" | "past";

/** Public credit roster of an organization for the current game: current members and history in one table, added and edited from a modal. */
export function OrganizationMembersPanel({
  organizationId,
  title,
  members,
  canManage,
}: {
  organizationId: number;
  title: string;
  members: AdminOrganizationMember[];
  canManage: boolean;
}) {
  const game = useGame();
  const t = useTranslations("admin.organizations.edit");
  const locale = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState<AdminOrganizationMember | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<AdminOrganizationMember | null>(null);
  const [status, setStatus] = useState<StatusFilter>("all");

  // Calendar dates (no time, no timezone), so no timezone aware <FormattedDate>.
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", year: "numeric" }), [locale]);
  const formatDate = (value: string | null) => formatCalendarDate(dateFormat, value, "-");

  const counts = useMemo(() => ({ current: members.filter((m) => m.isCurrent).length, past: members.filter((m) => !m.isCurrent).length }), [members]);
  const rows = useMemo(() => (status === "all" ? members : members.filter((m) => (status === "current") === m.isCurrent)), [members, status]);

  function handleDelete() {
    if (!deleting) return;
    const target = deleting;
    startTransition(async () => {
      const result = await deleteOrganizationMembership(game, target.membershipId);
      setDeleting(null);
      if (!result.ok) {
        toast.error(t("memberDeleteError"));
        return;
      }
      router.refresh();
      toast.success(t("memberDeleteSuccess"));
    });
  }

  const columns = useMemo<ColumnDef<AdminOrganizationMember>[]>(
    () => [
      {
        accessorKey: "handle",
        header: ({ column }) => <SortHeader column={column}>{t("memberColumnMember")}</SortHeader>,
        cell: ({ row }) => (
          <span className="flex items-center gap-2 font-medium">
            <CountryFlag code={row.original.countryCode} secondaryCode={row.original.secondaryCountryCode} className="size-3.5 shrink-0" />
            {row.original.handle}
          </span>
        ),
      },
      {
        id: "role",
        accessorFn: (member) => ORGANIZATION_MEMBER_ROLES.indexOf(member.role as (typeof ORGANIZATION_MEMBER_ROLES)[number]),
        header: ({ column }) => <SortHeader column={column}>{t("memberAddRole")}</SortHeader>,
        cell: ({ row }) => <Badge variant="outline">{t(`role.${row.original.role}` as "role.owner")}</Badge>,
      },
      {
        id: "since",
        accessorFn: (member) => member.since ?? "",
        header: ({ column }) => <SortHeader column={column}>{t("memberAddFromLabel")}</SortHeader>,
        cell: ({ row }) => <span className="text-muted-foreground">{formatDate(row.original.since)}</span>,
      },
      {
        id: "until",
        accessorFn: (member) => member.until ?? "9999-12-31",
        header: ({ column }) => <SortHeader column={column}>{t("memberAddUntilLabel")}</SortHeader>,
        cell: ({ row }) => <span className="text-muted-foreground">{row.original.until ? formatDate(row.original.until) : "-"}</span>,
      },
      {
        id: "status",
        accessorFn: (member) => (member.isCurrent ? "0" : "1"),
        header: ({ column }) => <SortHeader column={column}>{t("memberColumnStatus")}</SortHeader>,
        cell: ({ row }) => (
          <Badge variant={row.original.isCurrent ? "success" : "secondary"}>{row.original.isCurrent ? t("memberCurrent") : t("memberPast")}</Badge>
        ),
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) =>
          canManage ? (
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setEditing(row.original)}>
                <PencilIcon />
                {t("memberEdit")}
              </Button>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={t("memberDelete")}
                onClick={() => setDeleting(row.original)}
                className="text-destructive hover:text-destructive"
              >
                <Trash2Icon />
              </Button>
            </div>
          ) : null,
      },
    ],
    // formatDate only changes with the locale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canManage, locale, t],
  );

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          {title}
          <AdminInfoHint>{t("membersHint")}</AdminInfoHint>
        </h2>
        {canManage && (
          <Button onClick={() => setCreating(true)}>
            <PlusIcon />
            {t("memberAddTitle")}
          </Button>
        )}
      </div>

      <DataTable
        columns={columns}
        data={rows}
        getRowId={(row) => String(row.membershipId)}
        empty={t("membersEmpty")}
        initialSorting={[
          { id: "status", desc: false },
          { id: "since", desc: true },
        ]}
        toolbar={(table) => (
          <div className="flex flex-wrap items-center gap-3">
            <Input
              value={(table.getState().globalFilter as string) ?? ""}
              onChange={(e) => table.setGlobalFilter(e.target.value)}
              placeholder={t("memberSearchPlaceholder")}
              aria-label={t("memberSearchPlaceholder")}
              className="max-w-64"
            />
            <Segmented
              label={t("memberFilterLabel")}
              value={status}
              onValueChange={setStatus}
              className="ml-auto"
              options={[
                { value: "all", label: t("memberFilterAll", { count: members.length }) },
                { value: "current", label: t("memberFilterCurrent", { count: counts.current }) },
                { value: "past", label: t("memberFilterPast", { count: counts.past }) },
              ]}
            />
          </div>
        )}
      />

      <OrganizationMemberDialog organizationId={organizationId} member={editing} open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} />
      <OrganizationMemberDialog organizationId={organizationId} member={null} open={creating} onOpenChange={setCreating} />

      <AdminConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("memberDelete")}
        description={deleting ? t("memberDeleteConfirm", { handle: deleting.handle }) : undefined}
        confirmLabel={t("memberDelete")}
        cancelLabel={t("cancel")}
        onConfirm={handleDelete}
        pending={isPending}
        destructive
      />
    </section>
  );
}
