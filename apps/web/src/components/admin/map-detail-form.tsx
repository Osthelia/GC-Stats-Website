/**
 * GC-Stats - map-detail-form
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Textarea } from "@osthelia/dashboard-ui/components/textarea";
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { Label } from "@osthelia/dashboard-ui/components/label";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminField } from "@/components/admin/admin-field";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { MapFetchControls } from "@/components/admin/map-fetch-controls";
import { MapFetchSuggestions } from "@/components/admin/map-fetch-suggestions";
import type { FetchCandidate } from "@/lib/auto-fetch/candidates";
import { MapPicker } from "@/components/admin/map-picker";
import { updateMap, type MapInput, type MapFieldErrors } from "@/actions/admin-matches";
import { MAP_UNKNOWN } from "@/lib/valorant-maps";
import type { AdminMapRow } from "@/lib/admin-matches";
import { useGame } from "@/lib/use-game";

/**
 * "Basic info" + "Riot data" cards on the dedicated map admin page (5/12 + 7/12
 * row). One component owns the form state so a Merge in the right card can
 * update the apiMatchId field in the left card.
 */
export function MapDetailForm({
  map,
  canManage,
  riotPlayers,
  suggestions = [],
}: {
  map: AdminMapRow;
  canManage: boolean;
  riotPlayers?: ReactNode;
  suggestions?: FetchCandidate[];
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.matches.maps");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<MapFieldErrors>({});
  const [value, setValue] = useState<MapInput>({
    mapName: map.mapName ?? MAP_UNKNOWN,
    order: String(map.order),
    teamAScore: map.teamAScore !== null ? String(map.teamAScore) : "",
    teamBScore: map.teamBScore !== null ? String(map.teamBScore) : "",
    isCompleted: map.isCompleted,
    note: map.note ?? "",
    apiMatchId: map.apiMatchId ?? suggestions[0]?.apiMatchId ?? "",
  });

  const set = (patch: Partial<MapInput>) => setValue((prev) => ({ ...prev, ...patch }));
  const fieldErr = (field: keyof MapFieldErrors) => (fieldErrors[field] ? t(`fieldError.${fieldErrors[field]}`) : undefined);

  function handleSave() {
    setFieldErrors({});
    startTransition(async () => {
      const result = await updateMap(game, map.id, value);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        toast.error(t("mapSaveError"));
        return;
      }
      router.refresh();
      toast.success(t("mapUpdateSuccess"));
      if (result.resultLocked) toast.warning(t("resultLocked"));
    });
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      <form
        className="lg:col-span-5"
        onSubmit={(e) => {
          e.preventDefault();
          handleSave();
        }}
      >
        <AdminSectionCard title={t("basicInfoHeading")}>
          <fieldset disabled={!canManage} className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-4">
              <AdminField label={t("columnOrder")} htmlFor="map-order" required error={fieldErr("order")}>
                <Input
                  id="map-order"
                  type="number"
                  min={1}
                  value={value.order}
                  onChange={(e) => set({ order: e.target.value })}
                  aria-invalid={!!fieldErrors.order}
                />
              </AdminField>
              <AdminField label={t("columnMap")} htmlFor="map-name" required error={fieldErr("mapName")}>
                <MapPicker
                  id="map-name"
                  value={value.mapName}
                  onChange={(m) => set({ mapName: m })}
                  excludedMaps={[]}
                  allowClear={false}
                  placeholder={t("mapNone")}
                  unknownLabel={t("mapUnknown")}
                  searchPlaceholder={t("mapSearchPlaceholder")}
                  noResultsLabel={t("mapNoResults")}
                  invalid={!!fieldErrors.mapName}
                />
              </AdminField>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <AdminField label={t("columnScoreA")} htmlFor="map-score-a" hint={t("scoreForfeitHint")} error={fieldErr("teamAScore")}>
                <Input
                  id="map-score-a"
                  type="number"
                  min={-1}
                  value={value.teamAScore}
                  onChange={(e) => set({ teamAScore: e.target.value })}
                  aria-invalid={!!fieldErrors.teamAScore}
                />
              </AdminField>
              <AdminField label={t("columnScoreB")} htmlFor="map-score-b" error={fieldErr("teamBScore")}>
                <Input
                  id="map-score-b"
                  type="number"
                  min={-1}
                  value={value.teamBScore}
                  onChange={(e) => set({ teamBScore: e.target.value })}
                  aria-invalid={!!fieldErrors.teamBScore}
                />
              </AdminField>
            </div>

            <AdminField label={t("columnNote")} htmlFor="map-note" error={fieldErr("note")}>
              <Textarea
                id="map-note"
                rows={3}
                maxLength={500}
                value={value.note}
                onChange={(e) => set({ note: e.target.value })}
                aria-invalid={!!fieldErrors.note}
              />
            </AdminField>

            <div className="flex items-center gap-2">
              <Checkbox id="map-completed" checked={value.isCompleted} onCheckedChange={(c) => set({ isCompleted: c === true })} />
              <Label htmlFor="map-completed">{t("columnCompleted")}</Label>
            </div>

            {canManage && (
              <Button type="submit" className="self-start" disabled={isPending}>
                {isPending && <Spinner />}
                {isPending ? t("saving") : t("save")}
              </Button>
            )}
          </fieldset>
        </AdminSectionCard>
      </form>

      <div className="lg:col-span-7">
        <AdminSectionCard title={t("riotDataHeading")} contentClassName="flex flex-col gap-4">
          {!map.apiMatchId && suggestions.length > 0 && (
            <MapFetchSuggestions
              mapId={map.id}
              candidates={suggestions}
              selected={value.apiMatchId}
              canManage={canManage}
              onSelect={(apiMatchId) => set({ apiMatchId })}
            />
          )}
          <AdminField label={t("columnApiMatchId")} htmlFor="map-api-match-id" hint={t("apiMatchIdHint")} error={fieldErr("apiMatchId")}>
            <Input
              id="map-api-match-id"
              className="font-mono text-xs"
              value={value.apiMatchId}
              onChange={(e) => set({ apiMatchId: e.target.value })}
              aria-invalid={!!fieldErrors.apiMatchId}
              disabled={!canManage}
            />
          </AdminField>
          <MapFetchControls mapId={map.id} apiMatchId={value.apiMatchId.trim() || null} canManage={canManage} onMatchId={(apiMatchId) => set({ apiMatchId })} />
          {riotPlayers}
        </AdminSectionCard>
      </div>
    </div>
  );
}
