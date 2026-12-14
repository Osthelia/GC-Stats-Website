/**
 * GC-Stats - tournament-operations-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { DateTimeInput } from "@/components/admin/admin-datetime-input";
import { useDisplayTimezone } from "@/lib/site-settings";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { AdminField } from "@/components/admin/admin-field";
import { bulkPatchMatches, bulkCreateMatches, type BulkPatchFieldErrors, type BulkCreateFieldErrors } from "@/actions/admin-tournament-operations";
import { BulkMatchStatusCard } from "@/components/admin/bulk-match-status-card";
import { MatchScoreBackfillCard } from "@/components/admin/match-score-backfill-card";
import type { AdminContainerOption } from "@/lib/admin-tournament-detail";
import type { AdminMatchListRow } from "@/lib/admin-matches";
import { useGame } from "@/lib/use-game";
import { gameHasMaps } from "@gc-stats/db/game";
import { DateInput } from "@osthelia/dashboard-ui/components/date-input";

const ALL_CONTAINERS = "all";
const BEST_OF_VALUES = ["1", "3", "5"] as const;

export function TournamentOperationsPanel({
  tournamentId,
  containers,
  matches,
}: {
  tournamentId: number;
  containers: AdminContainerOption[];
  matches: AdminMatchListRow[];
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.operations");

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <PatchCard tournamentId={tournamentId} containers={containers} />
        <BulkCreateCard tournamentId={tournamentId} containers={containers} />
      </div>
      <BulkMatchStatusCard tournamentId={tournamentId} containers={containers} matches={matches} />
      {gameHasMaps(game) && <MatchScoreBackfillCard tournamentId={tournamentId} />}
      {containers.length === 0 && <p className="text-sm text-muted-foreground">{t("noContainers")}</p>}
    </div>
  );
}

function PatchCard({ tournamentId, containers }: { tournamentId: number; containers: AdminContainerOption[] }) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.operations");
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<BulkPatchFieldErrors>({});
  const [patch, setPatch] = useState("");
  const [containerId, setContainerId] = useState<string>(ALL_CONTAINERS);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const timeZone = useDisplayTimezone();

  const err = (field: keyof BulkPatchFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);

  function handleSubmit() {
    setFieldErrors({});
    startTransition(async () => {
      const result = await bulkPatchMatches(game, tournamentId, {
        patch,
        containerId: containerId === ALL_CONTAINERS ? null : Number(containerId),
        dateFrom,
        dateTo,
        timeZone,
      });
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      toast.success(t("patchSuccess", { count: result.count }));
    });
  }

  return (
    <AdminSectionCard title={t("patchSectionTitle")} description={t("patchSectionHint")} contentClassName="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AdminField label={t("fieldPatch")} htmlFor="op-patch" required error={err("patch")}>
          <Input
            id="op-patch"
            placeholder={t("fieldPatchPlaceholder")}
            value={patch}
            onChange={(e) => setPatch(e.target.value)}
            aria-invalid={!!fieldErrors.patch}
          />
        </AdminField>
        <AdminField label={t("fieldContainerScope")} htmlFor="op-container" error={err("containerId")}>
          <AdminSelectField
            id="op-container"
            value={containerId}
            options={[
              { value: ALL_CONTAINERS, label: t("fieldContainerScopeAll") },
              ...containers.map((c) => ({ value: String(c.id), label: `${c.stageName} · ${c.name}` })),
            ]}
            onValueChange={(v) => setContainerId(v)}
          />
        </AdminField>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AdminField label={t("fieldDateFrom")} htmlFor="op-date-from" error={err("dateFrom")}>
          <DateInput id="op-date-from" value={dateFrom} onChange={(v) => setDateFrom(v)} aria-invalid={!!fieldErrors.dateFrom} />
        </AdminField>
        <AdminField label={t("fieldDateTo")} htmlFor="op-date-to" error={err("dateTo")}>
          <DateInput id="op-date-to" value={dateTo} onChange={(v) => setDateTo(v)} aria-invalid={!!fieldErrors.dateTo} />
        </AdminField>
      </div>
      <div>
        <Button onClick={handleSubmit} disabled={isPending}>
          {isPending ? t("patchSubmitting") : t("patchSubmitButton")}
        </Button>
      </div>
    </AdminSectionCard>
  );
}

function BulkCreateCard({ tournamentId, containers }: { tournamentId: number; containers: AdminContainerOption[] }) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.operations");
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<BulkCreateFieldErrors>({});
  const [containerId, setContainerId] = useState<string>(containers[0] ? String(containers[0].id) : "");
  const [count, setCount] = useState("1");
  const [scheduledAt, setScheduledAt] = useState<string | null>(null);
  const [bestOf, setBestOf] = useState<string>("3");

  const err = (field: keyof BulkCreateFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);

  function handleSubmit() {
    setFieldErrors({});
    startTransition(async () => {
      const result = await bulkCreateMatches(game, tournamentId, {
        containerId: containerId ? Number(containerId) : null,
        count,
        scheduledAt: scheduledAt ?? "",
        bestOf,
      });
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      toast.success(t("bulkCreateSuccess", { count: result.count }));
    });
  }

  return (
    <AdminSectionCard title={t("bulkCreateSectionTitle")} description={t("bulkCreateSectionHint")} contentClassName="flex flex-col gap-4">
      <AdminField label={t("fieldTargetContainer")} htmlFor="op-target-container" required error={err("containerId")}>
        <AdminSelectField
          id="op-target-container"
          value={containerId}
          options={[...containers.map((c) => ({ value: String(c.id), label: `${c.stageName} · ${c.name}` }))]}
          onValueChange={(v) => setContainerId(v)}
        />
      </AdminField>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AdminField label={t("fieldCount")} htmlFor="op-count" required error={err("count")}>
          <Input id="op-count" type="number" min={1} max={100} value={count} onChange={(e) => setCount(e.target.value)} aria-invalid={!!fieldErrors.count} />
        </AdminField>
        <AdminField label={t("fieldScheduledAt")} htmlFor="op-scheduled-at" required error={err("scheduledAt")}>
          <DateTimeInput id="op-scheduled-at" value={scheduledAt} onChange={setScheduledAt} aria-invalid={!!fieldErrors.scheduledAt} />
        </AdminField>
        <AdminField label={t("fieldBestOf")} htmlFor="op-best-of" required error={err("bestOf")}>
          <AdminSelectField
            id="op-best-of"
            searchable={false}
            value={bestOf}
            options={BEST_OF_VALUES.map((v) => ({ value: v, label: `BO${v}` }))}
            onValueChange={(v) => setBestOf(v)}
          />
        </AdminField>
      </div>
      <div>
        <Button onClick={handleSubmit} disabled={isPending || containers.length === 0}>
          {isPending ? t("bulkCreateSubmitting") : t("bulkCreateSubmitButton")}
        </Button>
      </div>
    </AdminSectionCard>
  );
}
