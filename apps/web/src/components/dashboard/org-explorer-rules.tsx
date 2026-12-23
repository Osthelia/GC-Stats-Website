/**
 * GC-Stats - org-explorer-rules
 *
 * Who may spend the questions of an organization (roles or precise accounts)
 * and how many each of them.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { DataTable, SortHeader, type ColumnDef } from "@osthelia/dashboard-ui/components/data-table";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { RequiredMark } from "@/components/admin/required-mark";
import { UserPicker } from "@/components/admin/user-picker";
import { useRouter } from "@/i18n/navigation";
import { removeOrgGrant, saveOrgGrant, searchOrgExplorerMembers, type OrgGrantResult } from "@/lib/data-explorer/org-actions";
import type { OrgGrantRow } from "@/lib/data-explorer/org-data";
import { isDefaultGrant, LIMIT_PERIODS, LIMIT_UNITS, MAX_LIMITS, type LimitPeriod, type LimitUnit } from "@/lib/data-explorer/org-rules";
import type { OrganizationRoleSummary } from "@/lib/organization-roles-data";

type Draft = { key: number; unit: LimitUnit; period: LimitPeriod; value: string };
type Errors = Extract<OrgGrantResult, { ok: false }>;
type PickedUser = { id: string; username: string | null };

function RuleDialog({
  organizationId,
  grant,
  open,
  onOpenChange,
  roles,
  hasDefault,
}: {
  organizationId: number;
  hasDefault: boolean;
  grant: OrgGrantRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roles: OrganizationRoleSummary[];
}) {
  const t = useTranslations("dashboard.dataExplorer");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [target, setTarget] = useState<"default" | "role" | "user">("role");
  const [roleId, setRoleId] = useState("");
  const [user, setUser] = useState<PickedUser | null>(null);
  const [limits, setLimits] = useState<Draft[]>([]);
  const [errors, setErrors] = useState<Errors | null>(null);

  useEffect(() => {
    if (!open) return;
    setTarget("role");
    setRoleId("");
    setUser(null);
    setLimits((grant?.limits ?? []).map((l, key) => ({ key, unit: l.unit, period: l.period, value: String(l.value) })));
    setErrors(null);
  }, [open, grant]);

  const change = (key: number, patch: Partial<Draft>) => {
    setLimits((list) => list.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    setErrors(null);
  };

  function handleSubmit() {
    setErrors(null);
    startTransition(async () => {
      try {
        const result = await saveOrgGrant(organizationId, {
          grantId: grant?.id ?? null,
          isDefault: target === "default",
          userId: target === "user" ? (user?.id ?? null) : null,
          roleId: target === "role" && roleId ? Number(roleId) : null,
          limits: limits.map((l) => ({ unit: l.unit, period: l.period, value: l.value.trim() === "" ? null : Number(l.value) })),
        });
        if (!result.ok) {
          setErrors(result);
          return;
        }
        onOpenChange(false);
        router.refresh();
        toast.success(t("saved"));
      } catch {
        toast.error(t("errors.failed"));
      }
    });
  }

  const targetError = errors?.target ? t(`errors.${errors.target}`) : null;

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={grant ? t("editTitle", { name: isDefaultGrant(grant) ? t("targetDefault") : grant.label }) : t("addTitle")}
      submitLabel={t("save")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
      size="lg"
    >
      {grant ? (
        targetError && (
          <p role="alert" className="text-sm text-destructive">
            {targetError}
          </p>
        )
      ) : (
        <>
          <AdminField label={t("targetType")} htmlFor="explorer-rule-type" required>
            <AdminSelectField
              id="explorer-rule-type"
              value={target}
              onValueChange={(value) => {
                setTarget(value as typeof target);
                setErrors(null);
              }}
              options={[
                // One default per organization: it is edited from the table once set.
                ...(hasDefault ? [] : [{ value: "default", label: t("targetDefault") }]),
                { value: "role", label: t("targetRole") },
                { value: "user", label: t("targetUser") },
              ]}
            />
          </AdminField>
          {target === "default" ? (
            targetError && (
              <p role="alert" className="text-sm text-destructive">
                {targetError}
              </p>
            )
          ) : target === "role" ? (
            <AdminField label={t("targetRole")} htmlFor="explorer-rule-role" required error={targetError}>
              <AdminSelectField
                id="explorer-rule-role"
                value={roleId}
                onValueChange={(value) => {
                  setRoleId(value);
                  setErrors(null);
                }}
                options={roles.map((r) => ({ value: String(r.id), label: r.name }))}
              />
            </AdminField>
          ) : (
            <AdminField label={t("targetUser")} htmlFor="explorer-rule-user" required error={targetError}>
              <UserPicker
                id="explorer-rule-user"
                value={user}
                onChange={(next) => {
                  setUser(next);
                  setErrors(null);
                }}
                placeholder={t("userPlaceholder")}
                searchPlaceholder={t("userSearch")}
                noResultsLabel={t("userNoResults")}
                search={(q) => searchOrgExplorerMembers(organizationId, q)}
                invalid={!!targetError}
              />
            </AdminField>
          )}
        </>
      )}

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 flex items-center gap-2 text-sm font-medium">
          {t("limits")}
          <AdminInfoHint>{t("limitsHint")}</AdminInfoHint>
        </legend>
        {limits.length === 0 && <p className="text-sm text-muted-foreground">{t("unlimited")}</p>}
        {limits.map((limit, index) => (
          <div key={limit.key} className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1">
                <span className="sr-only">{t("value")}</span>
                <Input
                  type="number"
                  inputMode="numeric"
                  value={limit.value}
                  aria-invalid={!!errors?.limits?.[index]}
                  onChange={(e) => change(limit.key, { value: e.target.value })}
                  className="w-28"
                />
                <RequiredMark />
              </label>
              <AdminSelectField
                aria-label={t("unit")}
                value={limit.unit}
                // A percentage is always of the monthly quota.
                onValueChange={(value) => change(limit.key, value === "percent" ? { unit: "percent", period: "month" } : { unit: "requests" })}
                options={LIMIT_UNITS.map((unit) => ({ value: unit, label: t(`units.${unit}`) }))}
              />
              <AdminSelectField
                aria-label={t("period")}
                value={limit.period}
                disabled={limit.unit === "percent"}
                onValueChange={(value) => change(limit.key, { period: value as LimitPeriod })}
                options={LIMIT_PERIODS.map((period) => ({ value: period, label: t(`periods.${period}`) }))}
              />
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label={t("removeLimit")}
                onClick={() => {
                  setLimits((list) => list.filter((l) => l.key !== limit.key));
                  setErrors(null);
                }}
              >
                <Trash2Icon />
              </Button>
            </div>
            {errors?.limits?.[index] && (
              <p role="alert" className="text-sm text-destructive">
                {t(`limitErrors.${errors.limits[index]}`)}
              </p>
            )}
          </div>
        ))}
        {errors?.limits?.all && (
          <p role="alert" className="text-sm text-destructive">
            {t(`limitErrors.${errors.limits.all}`)}
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          disabled={limits.length >= MAX_LIMITS}
          onClick={() => setLimits((list) => [...list, { key: Math.max(-1, ...list.map((l) => l.key)) + 1, unit: "requests", period: "day", value: "" }])}
        >
          <PlusIcon />
          {t("addLimit")}
        </Button>
      </fieldset>
    </AdminFormDialog>
  );
}

export function OrgExplorerRules({ organizationId, grants, roles }: { organizationId: number; grants: OrgGrantRow[]; roles: OrganizationRoleSummary[] }) {
  const t = useTranslations("dashboard.dataExplorer");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<OrgGrantRow | null>(null);
  const [removing, setRemoving] = useState<OrgGrantRow | null>(null);

  function handleRemove() {
    if (!removing) return;
    const target = removing;
    startTransition(async () => {
      try {
        const result = await removeOrgGrant(organizationId, target.id);
        if (result.ok) toast.success(t("removed"));
        else toast.error(t("errors.notFound"));
        router.refresh();
      } catch {
        toast.error(t("errors.failed"));
      }
      setRemoving(null);
    });
  }

  const columns = useMemo<ColumnDef<OrgGrantRow>[]>(
    () => [
      {
        id: "target",
        accessorFn: (grant) => (isDefaultGrant(grant) ? "" : grant.label),
        header: ({ column }) => <SortHeader column={column}>{t("columnTarget")}</SortHeader>,
        cell: ({ row }) =>
          isDefaultGrant(row.original) ? (
            <Badge>{t("targetDefault")}</Badge>
          ) : (
            <span className="flex items-center gap-2 font-medium">
              {row.original.label}
              <Badge variant={row.original.roleId === null ? "outline" : "secondary"}>{t(row.original.roleId === null ? "targetUser" : "targetRole")}</Badge>
            </span>
          ),
      },
      {
        id: "limits",
        header: t("limits"),
        enableSorting: false,
        cell: ({ row }) =>
          row.original.limits.length === 0 ? (
            <span className="text-muted-foreground">{t("unlimited")}</span>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {row.original.limits.map((limit) => (
                <Badge key={`${limit.unit}-${limit.period}`} variant="outline">
                  {t(`summary.${limit.unit}`, { value: limit.value, period: t(`periods.${limit.period}`) })}
                </Badge>
              ))}
            </div>
          ),
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditing(row.original)}>
              <PencilIcon />
              {t("edit")}
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={t("remove")}
              onClick={() => setRemoving(row.original)}
              className="text-destructive hover:text-destructive"
            >
              <Trash2Icon />
            </Button>
          </div>
        ),
      },
    ],
    [t],
  );

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          {t("rulesTitle")}
          <AdminInfoHint>{t("rulesHint")}</AdminInfoHint>
        </h2>
        <Button onClick={() => setCreating(true)}>
          <PlusIcon />
          {t("addTitle")}
        </Button>
      </div>

      <DataTable columns={columns} data={grants} getRowId={(row) => String(row.id)} empty={t("rulesEmpty")} />

      <RuleDialog
        organizationId={organizationId}
        grant={null}
        open={creating}
        onOpenChange={setCreating}
        roles={roles}
        hasDefault={grants.some(isDefaultGrant)}
      />
      <RuleDialog
        organizationId={organizationId}
        grant={editing}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        roles={roles}
        hasDefault
      />

      <AdminConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t("removeTitle")}
        description={removing ? t("removeText", { name: isDefaultGrant(removing) ? t("targetDefault") : removing.label }) : undefined}
        confirmLabel={t("remove")}
        cancelLabel={t("cancel")}
        onConfirm={handleRemove}
        pending={isPending}
        destructive
      />
    </section>
  );
}
