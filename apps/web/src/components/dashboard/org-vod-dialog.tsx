/**
 * GC-Stats - org-vod-dialog
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminRemoteSelect } from "@/components/admin/admin-remote-select";
import { AdminSelectField, type AdminSelectOption } from "@/components/admin/admin-select-field";
import {
  addVod,
  getMapOptionsForVod,
  getMatchOptionsForVod,
  searchTournamentsForVod,
  updateVod,
  type CreditMatchOption,
  type MatchMapOption,
  type VodFieldErrors,
  type VodScope,
} from "@/actions/dashboard-vods";
import type { OrganizationVodRow } from "@/lib/dashboard-vods-data";
import type { NewsLanguageOption } from "@/lib/news-languages";
import { useGame } from "@/lib/use-game";
import { GAME_INFO } from "@gc-stats/db/game";

/** Translation keys of the map step of the VOD form: "Map" for Valorant, "Game" for LoL. */
const VOD_UNIT_KEYS = {
  Map: { scope: "scopeMap", label: "mapLabel", placeholder: "mapPlaceholder", loading: "mapLoading" },
  Game: { scope: "scopeGame", label: "gameLabel", placeholder: "gamePlaceholder", loading: "gameLoading" },
} as const;

type FormState = {
  tournament: AdminSelectOption | null;
  matchId: number | null;
  scope: VodScope;
  mapId: number | null;
  url: string;
  languageCode: string;
};

function initialState(vod: OrganizationVodRow | null, languages: NewsLanguageOption[]): FormState {
  return {
    tournament: null,
    matchId: null,
    scope: "wholeMatch",
    mapId: null,
    url: vod?.url ?? "",
    languageCode: vod?.languageCode ?? languages[0]?.code ?? "",
  };
}

/** Adds a VOD (no `vod`) or edits the URL and language of one, server side validated. The target of a VOD is fixed once created. */
export function OrgVodDialog({
  organizationId,
  vod,
  languages,
  open,
  onOpenChange,
}: {
  organizationId: number;
  vod: OrganizationVodRow | null;
  languages: NewsLanguageOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const game = useGame();
  const t = useTranslations("dashboard.vods");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState<FormState>(() => initialState(vod, languages));
  const [errors, setErrors] = useState<VodFieldErrors>({});
  const [matchOptions, setMatchOptions] = useState<CreditMatchOption[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [mapOptions, setMapOptions] = useState<MatchMapOption[]>([]);
  const [loadingMaps, setLoadingMaps] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(initialState(vod, languages));
      setErrors({});
    }
    // The languages list is static for the page, only opening or switching VOD resets the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, vod]);

  const tournamentId = form.tournament ? Number(form.tournament.value) : null;

  useEffect(() => {
    setMatchOptions([]);
    setLoadingMatches(tournamentId !== null);
    if (tournamentId === null) return;
    let cancelled = false;
    getMatchOptionsForVod(game, organizationId, tournamentId)
      .then((rows) => {
        if (!cancelled) setMatchOptions(rows);
      })
      .finally(() => {
        if (!cancelled) setLoadingMatches(false);
      });
    return () => {
      cancelled = true;
    };
  }, [game, organizationId, tournamentId]);

  useEffect(() => {
    setMapOptions([]);
    const wanted = form.scope === "map" && form.matchId !== null;
    setLoadingMaps(wanted);
    if (!wanted) return;
    let cancelled = false;
    getMapOptionsForVod(game, organizationId, form.matchId as number)
      .then((rows) => {
        if (!cancelled) setMapOptions(rows);
      })
      .finally(() => {
        if (!cancelled) setLoadingMaps(false);
      });
    return () => {
      cancelled = true;
    };
  }, [game, organizationId, form.scope, form.matchId]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));
  const err = (field: keyof VodFieldErrors) => (errors[field] ? t(`error.${errors[field]}` as "error.required") : undefined);
  const idPrefix = vod ? `vod-edit-${vod.id}` : "vod-add";
  const unitKeys = VOD_UNIT_KEYS[GAME_INFO[game].seriesUnit];

  function handleSubmit() {
    setErrors({});
    startTransition(async () => {
      if (vod) {
        const result = await updateVod(game, organizationId, vod.id, { url: form.url, languageCode: form.languageCode });
        if (!result.ok) {
          setErrors(result.fieldErrors);
          if (result.error) toast.error(t(`error.${result.error}`));
          return;
        }
      } else {
        const result = await addVod(game, organizationId, {
          tournamentId,
          matchId: form.matchId,
          scope: form.scope,
          mapId: form.mapId,
          url: form.url,
          languageCode: form.languageCode,
        });
        if (!result.ok) {
          setErrors(result.fieldErrors);
          return;
        }
      }
      onOpenChange(false);
      router.refresh();
      toast.success(vod ? t("saveSuccess") : t("addSuccess"));
    });
  }

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={vod ? t("editTitle") : t("addTitle")}
      description={vod ? `${vod.matchLabel}, ${vod.tournamentName} (${vod.mapLabel ?? t("targetWholeMatch")})` : undefined}
      submitLabel={vod ? t("save") : t("addSubmit")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
    >
      {!vod && (
        <>
          <AdminField label={t("tournamentLabel")} htmlFor={`${idPrefix}-tournament`} required error={err("tournament")}>
            <AdminRemoteSelect
              id={`${idPrefix}-tournament`}
              invalid={!!errors.tournament}
              value={form.tournament}
              onChange={(tournament) => setForm((prev) => ({ ...prev, tournament, matchId: null, mapId: null }))}
              search={(q) => searchTournamentsForVod(game, organizationId, q).then((rows) => rows.map((r) => ({ value: String(r.id), label: r.name })))}
              placeholder={t("tournamentPlaceholder")}
              searchPlaceholder={t("tournamentSearchPlaceholder")}
              emptyLabel={t("tournamentNoResults")}
            />
          </AdminField>

          <AdminField label={t("matchLabel")} htmlFor={`${idPrefix}-match`} required error={err("match")}>
            <AdminSelectField
              id={`${idPrefix}-match`}
              invalid={!!errors.match}
              disabled={!form.tournament || loadingMatches}
              value={form.matchId !== null ? String(form.matchId) : ""}
              options={matchOptions.map((m) => ({ value: String(m.id), label: m.label }))}
              onValueChange={(next) => setForm((prev) => ({ ...prev, matchId: Number(next), mapId: null }))}
              labels={{ placeholder: loadingMatches ? t("matchLoading") : !form.tournament ? t("matchPickTournamentFirst") : t("matchPlaceholder") }}
            />
          </AdminField>

          <AdminField label={t("scopeLabel")} htmlFor={`${idPrefix}-scope`} required>
            <AdminSelectField
              id={`${idPrefix}-scope`}
              searchable={false}
              disabled={form.matchId === null}
              value={form.scope}
              options={[
                { value: "wholeMatch", label: t("scopeWholeMatch") },
                { value: "map", label: t(unitKeys.scope) },
              ]}
              onValueChange={(next) => setForm((prev) => ({ ...prev, scope: next as VodScope, mapId: null }))}
            />
          </AdminField>

          {form.scope === "map" && (
            <AdminField label={t(unitKeys.label)} htmlFor={`${idPrefix}-map`} required error={err("map")}>
              <AdminSelectField
                id={`${idPrefix}-map`}
                invalid={!!errors.map}
                disabled={form.matchId === null || loadingMaps}
                value={form.mapId !== null ? String(form.mapId) : ""}
                options={mapOptions.map((m) => ({ value: String(m.id), label: m.label }))}
                onValueChange={(next) => set("mapId", Number(next))}
                labels={{ placeholder: loadingMaps ? t(unitKeys.loading) : t(unitKeys.placeholder) }}
              />
            </AdminField>
          )}
        </>
      )}

      <AdminField label={t("urlLabel")} htmlFor={`${idPrefix}-url`} required error={err("url")}>
        <Input
          id={`${idPrefix}-url`}
          value={form.url}
          onChange={(e) => set("url", e.target.value)}
          placeholder={t("urlPlaceholder")}
          aria-invalid={!!errors.url}
        />
      </AdminField>

      <AdminField label={t("languageLabel")} htmlFor={`${idPrefix}-language`} required error={err("languageCode")}>
        <AdminSelectField
          id={`${idPrefix}-language`}
          invalid={!!errors.languageCode}
          value={form.languageCode}
          options={languages.map((l) => ({ value: l.code, label: l.name }))}
          onValueChange={(next) => set("languageCode", next)}
          labels={{ placeholder: t("languagePlaceholder") }}
        />
      </AdminField>
    </AdminFormDialog>
  );
}
