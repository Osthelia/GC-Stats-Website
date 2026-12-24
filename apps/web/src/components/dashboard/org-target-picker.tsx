/**
 * GC-Stats - org-target-picker
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeftIcon, ChevronRightIcon, XIcon } from "lucide-react";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { cn } from "@/lib/utils";

export type OrgTargetScope = "tournament" | "match";

export type OrgTarget = {
  scope: OrgTargetScope;
  id: number;
  label: string;
  /** Name of the enclosing tournament, shown in the summary for a match. */
  parent: string | null;
  tournamentId: number;
};

type Row = { id: number; label: string };
type Crumb = { id: number; label: string };

const keyOf = (scope: OrgTargetScope, id: number) => `${scope}:${id}`;

/**
 * Dashboard v2 tournament to match browser, dashboard sibling of the credits picker.
 * The tournament level is searched server side, its matches are listed on open and filtered locally.
 * Navigating never changes the selection, which is kept (and summarised) across levels.
 * `selectableScopes` decides which levels carry a checkbox (a level without one is only browsable).
 */
export function OrgTargetPicker({
  value,
  onChange,
  searchTournaments,
  loadMatches,
  selectableScopes = ["match"],
  invalid,
}: {
  value: OrgTarget[];
  onChange: (next: OrgTarget[]) => void;
  searchTournaments: (query: string) => Promise<Row[]>;
  loadMatches: (tournamentId: number) => Promise<Row[]>;
  selectableScopes?: OrgTargetScope[];
  invalid?: boolean;
}) {
  const t = useTranslations("dashboard.targetPicker");
  const [tournament, setTournament] = useState<Crumb | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState("");

  const level: OrgTargetScope = tournament ? "match" : "tournament";
  const selectable = selectableScopes.includes(level);
  const selectedKeys = useMemo(() => new Set(value.map((v) => keyOf(v.scope, v.id))), [value]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const delay = level === "tournament" ? 250 : 0;
    const timeout = setTimeout(() => {
      const request = level === "tournament" ? searchTournaments(filter) : loadMatches(tournament!.id);
      request
        .then((result) => {
          if (cancelled) return;
          setRows(result);
        })
        .catch(() => {
          if (!cancelled) setRows([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, delay);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
    // The filter only restarts the search at the tournament level, matches are filtered locally.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level, tournament?.id, level === "tournament" ? filter : ""]);

  function open(row: Row) {
    setTournament({ id: row.id, label: row.label });
    setFilter("");
  }

  function back() {
    setTournament(null);
    setFilter("");
  }

  function toTarget(row: Row): OrgTarget {
    if (level === "tournament") return { scope: "tournament", id: row.id, label: row.label, parent: null, tournamentId: row.id };
    return { scope: "match", id: row.id, label: row.label, parent: tournament!.label, tournamentId: tournament!.id };
  }

  function toggle(row: Row) {
    const key = keyOf(level, row.id);
    onChange(selectedKeys.has(key) ? value.filter((v) => keyOf(v.scope, v.id) !== key) : [...value, toTarget(row)]);
  }

  const visibleRows = level === "tournament" ? rows : rows.filter((r) => r.label.toLowerCase().includes(filter.trim().toLowerCase()));
  const allVisibleSelected = selectable && visibleRows.length > 0 && visibleRows.every((r) => selectedKeys.has(keyOf(level, r.id)));

  function toggleAllVisible() {
    if (allVisibleSelected) {
      const visibleKeys = new Set(visibleRows.map((r) => keyOf(level, r.id)));
      onChange(value.filter((v) => !(v.scope === level && visibleKeys.has(keyOf(v.scope, v.id)))));
      return;
    }
    onChange([...value, ...visibleRows.filter((r) => !selectedKeys.has(keyOf(level, r.id))).map(toTarget)]);
  }

  /** Matches picked inside a tournament, hinted on its row before opening it. */
  const selectedInside = (row: Row) => (level === "tournament" ? value.filter((v) => v.scope === "match" && v.tournamentId === row.id).length : 0);

  const searchPlaceholder = level === "tournament" ? t("tournamentSearchPlaceholder") : t("matchSearchPlaceholder");
  const emptyLabel = level === "tournament" ? t("tournamentEmpty") : t("matchEmpty");

  return (
    <div className="flex flex-col gap-3">
      <div className={cn("flex flex-col gap-2 rounded-xl border bg-card p-2", invalid && "border-destructive")}>
        <nav aria-label={t("breadcrumb")} className="flex flex-wrap items-center gap-1 text-sm">
          <Button type="button" variant="ghost" size="sm" onClick={back} disabled={!tournament} className="disabled:opacity-100">
            {t("levelTournaments")}
          </Button>
          {tournament && (
            <>
              <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="max-w-64 truncate px-2 py-1 font-medium">{tournament.label}</span>
            </>
          )}
        </nav>

        <div className="flex items-center gap-2">
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={searchPlaceholder} aria-label={searchPlaceholder} />
          {selectable && visibleRows.length > 0 && (
            <Button type="button" variant="outline" size="sm" onClick={toggleAllVisible} className="shrink-0">
              {allVisibleSelected ? t("deselectAll") : t("selectAll")}
            </Button>
          )}
        </div>

        <div className="max-h-72 overflow-y-auto rounded-lg border">
          {tournament && (
            <button
              type="button"
              onClick={back}
              className="flex w-full items-center gap-2 border-b bg-muted/40 px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-accent active:bg-accent/70"
            >
              <ArrowLeftIcon className="size-4" />
              {t("goBack")}
            </button>
          )}
          {loading && (
            <div className="flex items-center justify-center gap-2 p-4 text-sm text-muted-foreground">
              <Spinner />
              {t("loading")}
            </div>
          )}
          {!loading && visibleRows.length === 0 && <p className="p-3 text-sm text-muted-foreground">{emptyLabel}</p>}
          {!loading &&
            visibleRows.map((row) => {
              const checked = selectedKeys.has(keyOf(level, row.id));
              const inside = selectedInside(row);
              return (
                <div key={row.id} className={cn("flex items-center border-b last:border-0", checked && "bg-primary/10")}>
                  {selectable ? (
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-3 py-2 text-sm transition-colors hover:bg-accent/40 active:bg-accent/60">
                      <Checkbox checked={checked} onCheckedChange={() => toggle(row)} />
                      <span className="truncate">{row.label}</span>
                      {inside > 0 && <InsideBadge label={t("selectedInside", { count: inside })} />}
                    </label>
                  ) : (
                    <button
                      type="button"
                      onClick={() => open(row)}
                      className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-accent/40 active:bg-accent/60"
                    >
                      <span className="truncate">{row.label}</span>
                      {inside > 0 && <InsideBadge label={t("selectedInside", { count: inside })} />}
                    </button>
                  )}
                  {level === "tournament" && (
                    <button
                      type="button"
                      onClick={() => open(row)}
                      aria-label={t("openLevel", { name: row.label })}
                      className="flex shrink-0 items-center gap-1.5 self-stretch border-l bg-muted/40 px-4 text-sm font-medium transition-colors hover:bg-accent active:bg-accent/70"
                    >
                      {t("openMatches")}
                      <ChevronRightIcon className="size-4" />
                    </button>
                  )}
                </div>
              );
            })}
        </div>
      </div>

      <OrgTargetSummary value={value} onChange={onChange} />
    </div>
  );
}

function InsideBadge({ label }: { label: string }) {
  return <span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">{label}</span>;
}

function OrgTargetSummary({ value, onChange }: { value: OrgTarget[]; onChange: (next: OrgTarget[]) => void }) {
  const t = useTranslations("dashboard.targetPicker");

  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-dashed bg-muted/30 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium">{t("summaryTitle", { count: value.length })}</p>
        {value.length > 0 && (
          <Button type="button" variant="ghost" size="xs" onClick={() => onChange([])}>
            {t("clearSelection")}
          </Button>
        )}
      </div>
      {value.length === 0 && <p className="text-sm text-muted-foreground">{t("summaryEmpty")}</p>}
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((v) => (
            <li key={keyOf(v.scope, v.id)} className="flex max-w-full items-center gap-1 rounded-md border bg-background py-0.5 pr-0.5 pl-2 text-xs">
              <span className="shrink-0 font-semibold text-primary">{t(`level.${v.scope}`)}</span>
              <span className="flex min-w-0 items-center gap-0.5 truncate">
                {v.parent && (
                  <span className="flex items-center gap-0.5 text-muted-foreground">
                    <span className="truncate">{v.parent}</span>
                    <ChevronRightIcon className="size-3 shrink-0" />
                  </span>
                )}
                <span className="truncate">{v.label}</span>
              </span>
              <button
                type="button"
                onClick={() => onChange(value.filter((x) => keyOf(x.scope, x.id) !== keyOf(v.scope, v.id)))}
                aria-label={t("removeTarget", { name: v.label })}
                className="shrink-0 rounded-sm p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground active:scale-90"
              >
                <XIcon className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
