/**
 * GC-Stats - org-streams-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PencilIcon, PlusIcon, Trash2Icon, UnlinkIcon } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Segmented } from "@osthelia/dashboard-ui/components/segmented";
import { DataTable, SortHeader, type ColumnDef } from "@osthelia/dashboard-ui/components/data-table";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { OrgStreamsExplainer } from "@/components/dashboard/org-streams-explainer";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import { OrgStreamChannelDialog } from "@/components/dashboard/org-stream-channel-dialog";
import { OrgStreamLinkForm } from "@/components/dashboard/org-stream-link-form";
import { deleteStreamChannel, unlinkStreamChannelFromMatch } from "@/actions/dashboard-streams";
import type { OrganizationStreamChannelRow, OrganizationStreamLink } from "@/lib/dashboard-streams-data";
import type { NewsLanguageOption } from "@/lib/news-languages";
import { useGame } from "@/lib/use-game";

type TimeFilter = "upcoming" | "all";

/** Stream channels of the organization and the matches they are linked to, dashboard v2 tables with dialogs for every create, edit and link. */
export function OrgStreamsPanel({
  organizationId,
  title,
  hint,
  channels,
  links,
  languages,
  canEdit,
  canDelete,
  canLink,
}: {
  organizationId: number;
  title: string;
  hint: string;
  channels: OrganizationStreamChannelRow[];
  links: OrganizationStreamLink[];
  languages: NewsLanguageOption[];
  canEdit: boolean;
  canDelete: boolean;
  canLink: boolean;
}) {
  const game = useGame();
  const t = useTranslations("dashboard.streams");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState<OrganizationStreamChannelRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<OrganizationStreamChannelRow | null>(null);
  const [unlinking, setUnlinking] = useState<OrganizationStreamLink | null>(null);
  const [timeFilter, setTimeFilter] = useState<TimeFilter>("upcoming");

  const languageName = (code: string) => languages.find((l) => l.code === code)?.name ?? code;
  const canManageChannel = canEdit || canDelete;

  const linkRows = useMemo(() => {
    if (timeFilter === "all") return links;
    const nowIso = new Date().toISOString();
    // A match without a known date is never hidden.
    return links.filter((l) => l.scheduledAt === null || l.scheduledAt >= nowIso);
  }, [links, timeFilter]);

  function confirmDelete() {
    if (!deleting) return;
    const target = deleting;
    startTransition(async () => {
      const result = await deleteStreamChannel(game, organizationId, target.id);
      setDeleting(null);
      if (!result.ok) {
        toast.error(t("deleteError"));
        return;
      }
      router.refresh();
      toast.success(t("deleteSuccess"));
    });
  }

  function confirmUnlink() {
    if (!unlinking) return;
    const target = unlinking;
    startTransition(async () => {
      const result = await unlinkStreamChannelFromMatch(game, organizationId, target.channelId, target.matchId);
      setUnlinking(null);
      if (!result.ok) {
        toast.error(t("unlinkError"));
        return;
      }
      router.refresh();
      toast.success(t("unlinkSuccess"));
    });
  }

  const channelColumns = useMemo<ColumnDef<OrganizationStreamChannelRow>[]>(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => <SortHeader column={column}>{t("nameLabel")}</SortHeader>,
        cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
      },
      {
        id: "platform",
        accessorFn: (c) => t(`platform.${c.platform}` as "platform.twitch"),
        header: ({ column }) => <SortHeader column={column}>{t("platformLabel")}</SortHeader>,
        cell: ({ row }) => <Badge variant="outline">{t(`platform.${row.original.platform}` as "platform.twitch")}</Badge>,
      },
      {
        id: "type",
        accessorFn: (c) => t(`type.${c.type}` as "type.official"),
        header: ({ column }) => <SortHeader column={column}>{t("typeLabel")}</SortHeader>,
        cell: ({ row }) => <span className="text-muted-foreground">{t(`type.${row.original.type}` as "type.official")}</span>,
      },
      {
        id: "language",
        accessorFn: (c) => languageName(c.languageCode),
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
      {
        id: "status",
        accessorFn: (c) => (c.isActive ? "0" : "1"),
        header: ({ column }) => <SortHeader column={column}>{t("statusLabel")}</SortHeader>,
        cell: ({ row }) => (
          <Badge variant={row.original.isActive ? "success" : "secondary"}>{row.original.isActive ? t("statusActive") : t("statusInactive")}</Badge>
        ),
      },
      ...(canManageChannel
        ? [
            {
              id: "actions",
              header: "",
              enableSorting: false,
              cell: ({ row }) => (
                <div className="flex justify-end gap-2">
                  {canEdit && (
                    <Button variant="outline" size="sm" onClick={() => setEditing(row.original)}>
                      <PencilIcon />
                      {t("editButton")}
                    </Button>
                  )}
                  {canDelete && (
                    <Button
                      variant="outline"
                      size="icon-sm"
                      aria-label={t("deleteButton")}
                      onClick={() => setDeleting(row.original)}
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2Icon />
                    </Button>
                  )}
                </div>
              ),
            } satisfies ColumnDef<OrganizationStreamChannelRow>,
          ]
        : []),
    ],
    // languageName only depends on the languages list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, canEdit, canDelete, canManageChannel, languages],
  );

  const linkColumns = useMemo<ColumnDef<OrganizationStreamLink>[]>(
    () => [
      {
        accessorKey: "channelName",
        header: ({ column }) => <SortHeader column={column}>{t("channelLabel")}</SortHeader>,
        cell: ({ row }) => <Badge variant="outline">{row.original.channelName}</Badge>,
      },
      {
        accessorKey: "matchLabel",
        header: ({ column }) => <SortHeader column={column}>{t("matchLabel")}</SortHeader>,
        cell: ({ row }) => <span className="font-medium">{row.original.matchLabel}</span>,
      },
      {
        accessorKey: "tournamentName",
        header: ({ column }) => <SortHeader column={column}>{t("tournamentLabel")}</SortHeader>,
        cell: ({ row }) => <span className="text-muted-foreground">{row.original.tournamentName}</span>,
      },
      {
        id: "scheduledAt",
        accessorFn: (l) => l.scheduledAt ?? "",
        header: ({ column }) => <SortHeader column={column}>{t("dateLabel")}</SortHeader>,
        cell: ({ row }) => (
          <span className="text-muted-foreground">{row.original.scheduledAt ? new Date(row.original.scheduledAt).toLocaleString() : "-"}</span>
        ),
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={() => setUnlinking(row.original)} className="text-destructive hover:text-destructive">
              <UnlinkIcon />
              {t("unlinkButton")}
            </Button>
          </div>
        ),
      },
    ],
    [t],
  );

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-semibold">
          {title}
          <AdminInfoHint>{hint}</AdminInfoHint>
        </h1>
        <OrgStreamsExplainer channels={channels} links={links} />
      </div>

      {!canManageChannel && !canLink && (
        <p className="rounded-lg border border-dashed bg-muted/30 px-3 py-2 text-sm text-muted-foreground">{t("readOnlyHint")}</p>
      )}

      {canLink && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t("linksTitle")}</h2>
          <OrgStreamLinkForm organizationId={organizationId} channels={channels} languages={languages} />

          <DataTable
            columns={linkColumns}
            data={linkRows}
            getRowId={(row) => `${row.channelId}-${row.matchId}`}
            empty={links.length === 0 ? t("linkEmpty") : t("linkFilterEmpty")}
            initialSorting={[{ id: "scheduledAt", desc: false }]}
            toolbar={(table) => (
              <div className="flex flex-wrap items-center gap-3">
                <Input
                  value={(table.getState().globalFilter as string) ?? ""}
                  onChange={(e) => table.setGlobalFilter(e.target.value)}
                  placeholder={t("linkSearchPlaceholder")}
                  aria-label={t("linkSearchPlaceholder")}
                  className="max-w-64"
                />
                <Segmented
                  label={t("linksTitle")}
                  value={timeFilter}
                  onValueChange={setTimeFilter}
                  className="ml-auto"
                  options={[
                    { value: "upcoming", label: t("filterUpcoming") },
                    { value: "all", label: t("filterAll") },
                  ]}
                />
              </div>
            )}
          />
        </section>
      )}

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{t("channelsTitle")}</h2>
          {canEdit && (
            <Button onClick={() => setCreating(true)}>
              <PlusIcon />
              {t("addTitle")}
            </Button>
          )}
        </div>

        <DataTable
          columns={channelColumns}
          data={channels}
          getRowId={(row) => String(row.id)}
          empty={t("empty")}
          initialSorting={[{ id: "name", desc: false }]}
          toolbar={(table) => (
            <Input
              value={(table.getState().globalFilter as string) ?? ""}
              onChange={(e) => table.setGlobalFilter(e.target.value)}
              placeholder={t("channelSearchPlaceholder")}
              aria-label={t("channelSearchPlaceholder")}
              className="max-w-64"
            />
          )}
        />
      </section>

      <OrgStreamChannelDialog
        organizationId={organizationId}
        channel={editing}
        languages={languages}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      />
      <OrgStreamChannelDialog organizationId={organizationId} channel={null} languages={languages} open={creating} onOpenChange={setCreating} />

      <AdminConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteButton")}
        description={deleting ? t("deleteConfirm", { name: deleting.name }) : undefined}
        confirmLabel={t("deleteButton")}
        cancelLabel={t("cancel")}
        onConfirm={confirmDelete}
        pending={isPending}
        destructive
      />
      <AdminConfirmDialog
        open={unlinking !== null}
        onOpenChange={(open) => !open && setUnlinking(null)}
        title={t("unlinkButton")}
        description={t("unlinkConfirm")}
        confirmLabel={t("unlinkButton")}
        cancelLabel={t("cancel")}
        onConfirm={confirmUnlink}
        pending={isPending}
        destructive
      />
    </div>
  );
}
