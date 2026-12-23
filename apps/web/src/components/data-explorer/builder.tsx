/**
 * GC-Stats - data-explorer builder
 *
 * Form of the query builder: view, columns, filters, sort and limit. The
 * server validates every value and each error is shown on its own field.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Info, Loader2, Play, Plus, X } from "lucide-react";
import { ExplorerResults } from "@/components/data-explorer/results";
import { useMemberLabel } from "@/components/data-explorer/use-member-label";
import { PublicEntityPicker } from "@/components/forms/public-entity-picker";
import { PublicSelect } from "@/components/forms/public-select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { runBuilderQuery } from "@/lib/data-explorer/actions";
import {
  DEFAULT_LIMIT,
  ENTITY_FILTERS,
  FILTER_OPERATORS,
  GRANULARITIES,
  HIDDEN_DIMENSIONS,
  MAX_DIMENSIONS,
  MAX_FILTERS,
  MAX_LIMIT,
  MAX_MEASURES,
  MAX_ORDER,
  MAX_VALUE_LENGTH,
  SUB_FIELDS,
  type ExplorerMember,
  type ExplorerResult,
  type ExplorerSchema,
  type ExplorerViewName,
  type QueryError,
} from "@/lib/data-explorer/types";
import { VALORANT_AGENTS } from "@/lib/valorant-agents";
import { VALORANT_MAP_POOL } from "@/lib/valorant-maps";
import { VALORANT_WEAPONS } from "@/lib/valorant-weapons";
import { cn } from "@/lib/utils";

type SortRow = { id: number; member: string; direction: "asc" | "desc" };
type FilterRow = { id: number; member: string; operator: string; values: string[]; entity: { id: number; label: string } | null };

const DEFAULTS: Record<ExplorerViewName, { measures: string[]; dimensions: string[] }> = {
  player_stats: { measures: ["maps_played", "avg_acs", "kd_ratio"], dimensions: ["player_handle"] },
  map_results: { measures: ["maps_played", "map_win_rate"], dimensions: ["team_name", "map_name"] },
  match_results: { measures: ["matches_played", "match_win_rate"], dimensions: ["team_name"] },
  team_rounds: { measures: ["rounds", "round_win_rate"], dimensions: ["team_name", "side"] },
  player_rounds: { measures: ["rounds", "round_win_rate"], dimensions: ["player_handle"] },
  kills: { measures: ["total_kills", "round_win_rate"], dimensions: ["killer_handle"] },
  damage: { measures: ["total_damage", "headshot_rate"], dimensions: ["player_handle"] },
  vetos: { measures: ["total_picks", "total_bans"], dimensions: ["map_name"] },
  rosters: { measures: ["total_players"], dimensions: ["team_name"] },
  points: { measures: ["total_points"], dimensions: ["ranking_name", "team_name"] },
};

const BUY_TYPES = ["pistol", "eco", "force", "full"];
const SIDES = ["attack", "defense"];
/** Weapon of a kill: abilities are named after their slot. */
const KILL_WEAPONS = [...VALORANT_WEAPONS, "Headhunter", "Tour De Force", "Overdrive", "Melee", "Ultimate", "Ability1", "Ability2", "GrenadeAbility"];
const VALUE_LISTS: Record<string, readonly string[]> = {
  map_name: VALORANT_MAP_POOL,
  role: ["player", "player-igl", "sub", "coach", "assistant coach", "performance coach", "analyst", "manager"],
  point_source: ["placement", "match_win", "adjustment"],
  agent_name: VALORANT_AGENTS,
  killer_agent: VALORANT_AGENTS,
  victim_agent: VALORANT_AGENTS,
  weapon: KILL_WEAPONS,
  death_weapon: KILL_WEAPONS,
  first_kill_weapon: KILL_WEAPONS,
  first_blood_weapon: KILL_WEAPONS,
  killer_loadout_weapon: VALORANT_WEAPONS,
  victim_loadout_weapon: VALORANT_WEAPONS,
  side: SIDES,
  picked_side: SIDES,
  buy_type: BUY_TYPES,
  opponent_buy_type: BUY_TYPES,
  win_type: ["elimination", "defuse", "detonate", "time"],
  plant_site: ["A", "B", "C"],
  veto_type: ["pick", "ban", "decider"],
  damage_type: ["Weapon", "Ability", "Bomb", "Melee", "Fall"],
  armor: ["Heavy Armor", "Light Armor", "Regen Shield"],
};

const INPUT_CLASS =
  "w-full rounded-[9px] border border-neutral-700 bg-[var(--gcs-surface-2)] px-3 py-2 text-[13.5px] text-neutral-50 outline-none transition-colors focus:border-[#e4ae22]/60";
const SECONDARY_BUTTON =
  "inline-flex items-center gap-1.5 rounded-[9px] border border-neutral-700 px-3 py-2 text-[12.5px] font-semibold text-neutral-300 transition-all hover:border-[#e4ae22]/60 active:scale-[0.97] disabled:opacity-50";

const isFilterable = (name: string) => !HIDDEN_DIMENSIONS.includes(name) || name in ENTITY_FILTERS;

export function ExplorerBuilder({ schema }: { schema: ExplorerSchema }) {
  const t = useTranslations("dataExplorer");
  const memberLabel = useMemberLabel();
  const nextId = useRef(1);

  const [viewName, setViewName] = useState<ExplorerViewName>(schema[0]!.name);
  const view = schema.find((v) => v.name === viewName)!;
  const available = (kind: "measures" | "dimensions", names: string[]) => names.filter((n) => view[kind].some((m) => m.name === n));

  const [measures, setMeasures] = useState(() => available("measures", DEFAULTS[viewName].measures));
  const [dimensions, setDimensions] = useState(() => available("dimensions", DEFAULTS[viewName].dimensions));
  const [granularity, setGranularity] = useState("month");
  const [filters, setFilters] = useState<FilterRow[]>(() => [{ id: 0, member: "tournament_id", operator: "equals", values: [], entity: null }]);
  const [sorts, setSorts] = useState<SortRow[]>([]);
  const [limit, setLimit] = useState(String(DEFAULT_LIMIT));
  const [fieldSearch, setFieldSearch] = useState("");
  const [errors, setErrors] = useState<QueryError[]>([]);
  const [result, setResult] = useState<ExplorerResult | null>(null);
  const [pending, startTransition] = useTransition();

  const filterMembers: ExplorerMember[] = [...view.dimensions.filter((d) => isFilterable(d.name)), ...view.measures];
  const selected = [...dimensions, ...measures];
  // The columns, and the sub fields of the groupings (the nationality of a player).
  const sortable = [
    ...selected,
    ...dimensions.flatMap((name) => (SUB_FIELDS[name] ?? []).filter((sub) => view.dimensions.some((d) => d.name === sub) && !selected.includes(sub))),
  ];
  const hasDate = dimensions.some((n) => view.dimensions.find((d) => d.name === n)?.type === "time");

  function changeView(name: ExplorerViewName) {
    const next = schema.find((v) => v.name === name)!;
    const members = [...next.measures, ...next.dimensions];
    setViewName(name);
    setMeasures(DEFAULTS[name].measures.filter((n) => next.measures.some((m) => m.name === n)));
    setDimensions(DEFAULTS[name].dimensions.filter((n) => next.dimensions.some((m) => m.name === n)));
    // Filters shared by both views (tournament, team...) are kept.
    setFilters((rows) => rows.filter((row) => members.some((m) => m.name === row.member)));
    setSorts([]);
    setFieldSearch("");
    setErrors([]);
    setResult(null);
  }

  function updateFilter(id: number, patch: Partial<FilterRow>) {
    setFilters((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
    // A message about the previous value would be misleading, the next run checks again.
    setErrors((current) => current.filter((e) => !e.field.startsWith("filters")));
  }

  function run() {
    // Without a choice, the first measure ranks the rows, else the first column.
    const chosen = sorts.filter((row) => sortable.includes(row.member)).map(({ member, direction }) => ({ member, direction }));
    const sortBy = measures[0] ?? dimensions[0];
    const order = chosen.length > 0 ? chosen : sortBy ? [{ member: sortBy, direction: "desc" as const }] : [];
    startTransition(async () => {
      try {
        const response = await runBuilderQuery({
          view: viewName,
          measures,
          dimensions,
          granularity,
          filters: filters.map(({ member, operator, values }) => ({ member, operator, values })),
          order,
          limit: Number(limit),
        });
        setErrors(response.status === "invalid" ? response.errors : []);
        setResult(response.status === "invalid" ? null : response);
      } catch {
        setErrors([]);
        setResult({ status: "error", code: "failed" });
      }
    });
  }

  function errorsFor(field: string) {
    return errors
      .filter((e) => e.field === field)
      .map((e) => (
        <p key={e.code} role="alert" className="text-[12.5px] text-red-400">
          {t(`errors.fields.${e.code}`, { max: MAX_LIMIT })}
        </p>
      ));
  }

  function chips(members: ExplorerMember[], value: string[], onChange: (next: string[]) => void, max: number) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {members.map((member) => {
          const active = value.includes(member.name);
          // Selected fields stay visible whatever the search.
          if (!active && !memberLabel(member.name).toLocaleLowerCase().includes(fieldSearch.trim().toLocaleLowerCase())) return null;
          return (
            <button
              key={member.name}
              type="button"
              aria-pressed={active}
              disabled={!active && value.length >= max}
              onClick={() => onChange(active ? value.filter((n) => n !== member.name) : [...value, member.name])}
              className={cn(
                "rounded-full border px-3 py-1.5 text-[12.5px] transition-all active:scale-[0.97] disabled:opacity-40",
                active ? "border-[#e4ae22] bg-[#e4ae22]/15 text-neutral-50" : "border-neutral-700 text-neutral-400 hover:border-neutral-500",
              )}
            >
              {memberLabel(member.name)}
            </button>
          );
        })}
      </div>
    );
  }

  function valueControl(row: FilterRow, member: ExplorerMember) {
    if (row.operator === "set" || row.operator === "notSet") return null;
    const set = (value: string, index = 0) => {
      const values = [...row.values];
      values[index] = value;
      updateFilter(row.id, { values });
    };
    const entity = ENTITY_FILTERS[member.name];
    if (entity) {
      return (
        <PublicEntityPicker
          type={entity}
          game="valorant"
          value={row.entity}
          onChange={(picked) => updateFilter(row.id, { entity: picked, values: picked ? [String(picked.id)] : [] })}
          placeholder={t(`pickers.${entity}`)}
          searchPlaceholder={t("pickers.search")}
          noResultsLabel={t("pickers.noResults")}
        />
      );
    }
    if (member.type === "time") {
      return (
        <div className="flex flex-wrap items-center gap-2">
          {[0, 1].map((index) => (
            <input
              key={index}
              type="date"
              aria-label={t(index === 0 ? "form.from" : "form.to")}
              value={row.values[index] ?? ""}
              onChange={(e) => set(e.target.value, index)}
              className={cn(INPUT_CLASS, "w-auto [color-scheme:dark]")}
            />
          ))}
        </div>
      );
    }
    const list = member.type === "boolean" ? ["true", "false"] : (row.operator === "equals" || row.operator === "notEquals") && VALUE_LISTS[member.name];
    if (list) {
      return (
        <PublicSelect
          value={row.values[0] ?? ""}
          onChange={(value) => set(value)}
          options={[
            { value: "", label: t("form.chooseValue") },
            ...list.map((value) => ({ value, label: member.type === "boolean" ? t(`boolean.${value}`) : value })),
          ]}
        />
      );
    }
    return (
      <input
        value={row.values[0] ?? ""}
        inputMode={member.type === "number" ? "decimal" : "text"}
        maxLength={MAX_VALUE_LENGTH}
        aria-label={t("form.value")}
        placeholder={t("form.value")}
        onChange={(e) => set(e.target.value)}
        className={INPUT_CLASS}
      />
    );
  }

  const label = (text: string, required = false) => (
    <span className="text-[12px] font-semibold tracking-wide text-neutral-500 uppercase">
      {text}
      {required && <span className="ml-0.5 text-red-500">*</span>}
    </span>
  );

  return (
    <div className="space-y-6">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
        className="space-y-6 rounded-2xl border border-neutral-800 bg-[var(--gcs-surface)] p-5"
      >
        <div className="flex flex-col items-start gap-2">
          {label(t("form.view"), true)}
          <PublicSelect
            value={viewName}
            onChange={(value) => changeView(value as ExplorerViewName)}
            options={schema.map((v) => ({ value: v.name, label: t(`views.${v.name}`) }))}
          />
          {errorsFor("view")}
        </div>

        <input
          type="search"
          value={fieldSearch}
          onChange={(e) => setFieldSearch(e.target.value)}
          aria-label={t("form.searchField")}
          placeholder={t("form.searchField")}
          className={cn(INPUT_CLASS, "sm:max-w-xs")}
        />

        <div className="flex flex-col gap-2">
          {label(t("form.measures"), true)}
          {chips(view.measures, measures, setMeasures, MAX_MEASURES)}
          {errorsFor("measures")}
        </div>

        <div className="flex flex-col gap-2">
          {label(t("form.dimensions"))}
          {chips(
            view.dimensions.filter((d) => !HIDDEN_DIMENSIONS.includes(d.name)),
            dimensions,
            setDimensions,
            MAX_DIMENSIONS,
          )}
          {errorsFor("dimensions")}
          {hasDate && (
            <div className="flex flex-col items-start gap-2">
              {label(t("form.granularity"), true)}
              <PublicSelect value={granularity} onChange={setGranularity} options={GRANULARITIES.map((g) => ({ value: g, label: t(`granularity.${g}`) }))} />
              {errorsFor("granularity")}
            </div>
          )}
        </div>

        <div className="flex flex-col items-start gap-2">
          <div className="flex items-center gap-1.5">
            {label(t("form.filters"), true)}
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger type="button" aria-label={t("form.scopeHelp")} className="text-neutral-500 transition-colors hover:text-[#e4ae22]">
                  <Info className="size-3.5" />
                </TooltipTrigger>
                <TooltipContent>{t("form.scopeHelp")}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
          {filters.map((row, index) => {
            const member = filterMembers.find((m) => m.name === row.member) ?? filterMembers[0]!;
            const operators: readonly string[] = member.name in ENTITY_FILTERS ? ["equals", "notEquals", "set", "notSet"] : FILTER_OPERATORS[member.type];
            return (
              <div key={row.id} className="flex w-full flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <PublicSelect
                    searchPlaceholder={t("form.searchField")}
                    value={row.member}
                    onChange={(name) => {
                      const type = filterMembers.find((m) => m.name === name)!.type;
                      updateFilter(row.id, { member: name, operator: FILTER_OPERATORS[type][0], values: [], entity: null });
                    }}
                    options={filterMembers.map((m) => ({ value: m.name, label: memberLabel(m.name) }))}
                  />
                  <PublicSelect
                    value={row.operator}
                    onChange={(operator) => updateFilter(row.id, { operator })}
                    options={operators.map((op) => ({ value: op, label: t(`operators.${op}`) }))}
                  />
                  <div className="min-w-[220px] flex-1 sm:max-w-md">{valueControl(row, member)}</div>
                  <button
                    type="button"
                    aria-label={t("form.removeFilter")}
                    onClick={() => {
                      setFilters((rows) => rows.filter((r) => r.id !== row.id));
                      setErrors([]);
                    }}
                    className="rounded-md p-1.5 text-neutral-500 transition-all hover:text-red-400 active:scale-90"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                {errorsFor(`filters.${index}.member`)}
                {errorsFor(`filters.${index}.operator`)}
                {errorsFor(`filters.${index}.values`)}
              </div>
            );
          })}
          <button
            type="button"
            disabled={filters.length >= MAX_FILTERS}
            onClick={() => {
              const id = nextId.current++;
              setFilters((rows) => [...rows, { id, member: "tournament_id", operator: "equals", values: [], entity: null }]);
            }}
            className={SECONDARY_BUTTON}
          >
            <Plus className="size-3.5" />
            {t("form.addFilter")}
          </button>
          {errorsFor("filters")}
        </div>

        <div className="flex flex-wrap items-start gap-4">
          <div className="flex flex-col items-start gap-2">
            {label(t("form.sortBy"))}
            {sorts.length === 0 && <p className="text-[13px] text-neutral-500">{t("form.sortDefault")}</p>}
            {sorts.map((row) => (
              <div key={row.id} className="flex flex-wrap items-center gap-2">
                <PublicSelect
                  value={sortable.includes(row.member) ? row.member : ""}
                  onChange={(member) => setSorts((rows) => rows.map((r) => (r.id === row.id ? { ...r, member } : r)))}
                  options={sortable.map((name) => ({ value: name, label: memberLabel(name) }))}
                />
                <PublicSelect
                  value={row.direction}
                  onChange={(value) => setSorts((rows) => rows.map((r) => (r.id === row.id ? { ...r, direction: value as "asc" | "desc" } : r)))}
                  options={[
                    { value: "desc", label: t("form.descending") },
                    { value: "asc", label: t("form.ascending") },
                  ]}
                />
                <button
                  type="button"
                  aria-label={t("form.removeSort")}
                  onClick={() => {
                    setSorts((rows) => rows.filter((r) => r.id !== row.id));
                    setErrors((current) => current.filter((e) => e.field !== "order"));
                  }}
                  className="rounded-md p-1.5 text-neutral-500 transition-all hover:text-red-400 active:scale-90"
                >
                  <X className="size-4" />
                </button>
              </div>
            ))}
            <button
              type="button"
              disabled={sorts.length >= MAX_ORDER || sortable.length === 0}
              onClick={() => {
                const id = nextId.current++;
                const taken = sorts.map((r) => r.member);
                setSorts((rows) => [...rows, { id, member: sortable.find((name) => !taken.includes(name)) ?? sortable[0]!, direction: "desc" }]);
                setErrors((current) => current.filter((e) => e.field !== "order"));
              }}
              className={SECONDARY_BUTTON}
            >
              <Plus className="size-3.5" />
              {t("form.addSort")}
            </button>
            {errorsFor("order")}
          </div>
          <label className="flex flex-col items-start gap-2">
            {label(t("form.limit"), true)}
            <input value={limit} inputMode="numeric" onChange={(e) => setLimit(e.target.value)} className={cn(INPUT_CLASS, "w-28")} />
            {errorsFor("limit")}
          </label>
        </div>

        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-[9px] bg-[#e4ae22] px-5 py-2.5 text-[13.5px] font-semibold text-[#0e0e0e] transition-all hover:bg-[#f0bc33] active:scale-[0.97] disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
          {pending ? t("form.running") : t("form.run")}
        </button>
      </form>

      <ExplorerResults result={result} pending={pending} />
    </div>
  );
}
