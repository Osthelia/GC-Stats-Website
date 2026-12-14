/**
 * GC-Stats - org-production-credits-panel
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
import { DataTable, SortHeader, type ColumnDef } from "@osthelia/dashboard-ui/components/data-table";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { CountryFlag } from "@/components/admin/country-flag";
import { OrgProductionCreditDialog } from "@/components/dashboard/org-production-credit-dialog";
import { deleteProductionCredit } from "@/actions/dashboard-production-credits";
import { PRODUCTION_CREDIT_ROLES } from "@/lib/production-credit-roles";
import type { OrgProductionCredit } from "@/lib/production-credits-data";
import { useGame } from "@/lib/use-game";
import { GAME_INFO } from "@gc-stats/db/game";

const ALL = "all";

/** What the credit is attached to inside its tournament, empty for a tournament wide credit. */
function targetDetail({ target }: OrgProductionCredit): string {
  if (target.scope === "tournament") return "";
  return target.scope === "map" ? `${target.mapLabel}, ${target.label}` : target.label;
}

/** Production credits of the organization for the current game, searchable and filterable by tournament, person and role. */
export function OrgProductionCreditsPanel({
  organizationId,
  title,
  credits,
  canManage,
}: {
  organizationId: number;
  title: string;
  credits: OrgProductionCredit[];
  canManage: boolean;
}) {
  const game = useGame();
  const t = useTranslations("dashboard.credits");
  const locale = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<OrgProductionCredit | null>(null);
  const [deleting, setDeleting] = useState<OrgProductionCredit | null>(null);
  const [pickedTournament, setTournamentFilter] = useState(ALL);
  const [pickedPerson, setPersonFilter] = useState(ALL);
  const [pickedRole, setRoleFilter] = useState(ALL);

  // credit.role is free text: a known role is translated, a custom one is shown as typed.
  const roleLabel = (role: string) => ((PRODUCTION_CREDIT_ROLES as readonly string[]).includes(role) ? t(`role.${role}` as "role.caster") : role);

  // Each filter only offers the values present in the credits.
  const tournamentOptions = useMemo(() => {
    const names = new Map<string, string>();
    for (const { target } of credits) if (target.tournamentId !== null) names.set(String(target.tournamentId), target.tournamentName ?? "?");
    return [...names].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, locale));
  }, [credits, locale]);

  const personOptions = useMemo(() => {
    const people = new Map(credits.map((c) => [String(c.personId), c]));
    return [...people]
      .map(([value, c]) => ({
        value,
        label: c.handle,
        icon: <CountryFlag code={c.countryCode} secondaryCode={c.secondaryCountryCode} className="h-3 w-4" />,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, locale));
  }, [credits, locale]);

  const roleOptions = [...new Set(credits.map((c) => c.role))]
    .map((role) => ({ value: role, label: roleLabel(role) }))
    .sort((a, b) => a.label.localeCompare(b.label, locale));

  // A picked value can disappear (its last credit was removed): fall back to no filter.
  const stillOffered = (picked: string, options: { value: string }[]) => (options.some((o) => o.value === picked) ? picked : ALL);
  const tournamentFilter = stillOffered(pickedTournament, tournamentOptions);
  const personFilter = stillOffered(pickedPerson, personOptions);
  const roleFilter = stillOffered(pickedRole, roleOptions);

  const rows = useMemo(
    () =>
      credits.filter(
        (c) =>
          (tournamentFilter === ALL || String(c.target.tournamentId) === tournamentFilter) &&
          (personFilter === ALL || String(c.personId) === personFilter) &&
          (roleFilter === ALL || c.role === roleFilter),
      ),
    [credits, tournamentFilter, personFilter, roleFilter],
  );

  function handleDelete() {
    if (!deleting) return;
    const target = deleting;
    startTransition(async () => {
      const result = await deleteProductionCredit(game, organizationId, target.id);
      setDeleting(null);
      if (!result.ok) {
        toast.error(t("deleteError"));
        return;
      }
      router.refresh();
      toast.success(t("deleteSuccess"));
    });
  }

  const columns = useMemo<ColumnDef<OrgProductionCredit>[]>(
    () => [
      {
        accessorKey: "handle",
        header: ({ column }) => <SortHeader column={column}>{t("personLabel")}</SortHeader>,
        cell: ({ row }) => (
          <span className="flex items-center gap-2 font-medium">
            <CountryFlag code={row.original.countryCode} secondaryCode={row.original.secondaryCountryCode} className="size-3.5 shrink-0" />
            {row.original.handle}
          </span>
        ),
      },
      {
        id: "role",
        accessorFn: (credit) => roleLabel(credit.role),
        header: ({ column }) => <SortHeader column={column}>{t("roleLabel")}</SortHeader>,
        cell: ({ row }) => <Badge variant="outline">{roleLabel(row.original.role)}</Badge>,
      },
      {
        id: "title",
        accessorFn: (credit) => credit.titleOverride ?? "",
        header: ({ column }) => <SortHeader column={column}>{t("titleOverrideLabel")}</SortHeader>,
        cell: ({ row }) => <span className="text-muted-foreground">{row.original.titleOverride ?? "-"}</span>,
      },
      {
        id: "tournament",
        accessorFn: (credit) => credit.target.tournamentName ?? "",
        header: ({ column }) => <SortHeader column={column}>{t("level.tournament")}</SortHeader>,
        cell: ({ row }) => row.original.target.tournamentName ?? "-",
      },
      {
        id: "target",
        accessorFn: targetDetail,
        header: ({ column }) => <SortHeader column={column}>{t("columnTarget")}</SortHeader>,
        cell: ({ row }) => {
          const { scope } = row.original.target;
          const level = scope === "map" && GAME_INFO[game].seriesUnit === "Game" ? "game" : scope;
          return (
            <span className="flex items-center gap-2">
              <Badge variant="secondary">{t(`level.${level}`)}</Badge>
              <span className="text-muted-foreground">{targetDetail(row.original)}</span>
            </span>
          );
        },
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
            } satisfies ColumnDef<OrgProductionCredit>,
          ]
        : []),
    ],
    // roleLabel only changes with the translations.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canManage, game, t],
  );

  const filters = [
    { label: t("level.tournament"), allLabel: t("filterAllTournaments"), value: tournamentFilter, onChange: setTournamentFilter, options: tournamentOptions },
    { label: t("personLabel"), allLabel: t("filterAllPeople"), value: personFilter, onChange: setPersonFilter, options: personOptions },
    { label: t("roleLabel"), allLabel: t("filterAllRoles"), value: roleFilter, onChange: setRoleFilter, options: roleOptions },
  ];

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-semibold">
          {title}
          <AdminInfoHint>{t("hint")}</AdminInfoHint>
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
        empty={credits.length === 0 ? t("empty") : t("noMatch")}
        toolbar={(table) => (
          <div className="flex flex-wrap items-center gap-3">
            <Input
              value={(table.getState().globalFilter as string) ?? ""}
              onChange={(e) => table.setGlobalFilter(e.target.value)}
              placeholder={t("searchPlaceholder")}
              aria-label={t("searchPlaceholder")}
              className="max-w-64"
            />
            {filters.map((filter) => (
              <AdminSelectField
                key={filter.label}
                aria-label={filter.label}
                className="w-52"
                value={filter.value}
                options={[{ value: ALL, label: filter.allLabel }, ...filter.options]}
                onValueChange={filter.onChange}
              />
            ))}
          </div>
        )}
      />

      <OrgProductionCreditDialog organizationId={organizationId} credit={null} open={creating} onOpenChange={setCreating} />
      <OrgProductionCreditDialog organizationId={organizationId} credit={editing} open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} />

      <AdminConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteButton")}
        description={deleting ? t("deleteConfirm", { name: deleting.handle }) : undefined}
        confirmLabel={t("deleteButton")}
        cancelLabel={t("cancel")}
        onConfirm={handleDelete}
        pending={isPending}
        destructive
      />
    </section>
  );
}
