/**
 * GC-Stats - data-explorer results
 *
 * Table of a query's rows, with a bar chart of one measure over the first rows.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CopyQuery } from "@/components/data-explorer/copy-query";
import { useMemberLabel } from "@/components/data-explorer/use-member-label";
import { PublicSelect } from "@/components/forms/public-select";
import type { ExplorerColumn, ExplorerResult, ExplorerRow, Granularity } from "@/lib/data-explorer/types";

const CHART_ROWS = 25;
const BAR_STEP_PX = 26;
const AXIS_TICK = { fill: "#a3a3a3", fontSize: 11 };

function useCellFormatter(granularity: Granularity | null) {
  const locale = useLocale();
  const t = useTranslations("dataExplorer");
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    year: "numeric",
    ...(granularity === "year" ? {} : { month: "2-digit" }),
    ...(granularity === "day" || granularity === "week" ? { day: "2-digit" } : {}),
  });
  return (column: ExplorerColumn, row: ExplorerRow): string => {
    const value = row[column.key];
    if (value === null || value === undefined || value === "") return "-";
    // Cube sends timestamps without a zone, they are UTC.
    if (column.type === "time") return date.format(new Date(`${String(value).replace(/Z$/, "")}Z`));
    if (column.type === "boolean") return t(`boolean.${String(value) === "true" || value === 1 ? "true" : "false"}`);
    if (column.type === "number") return number.format(Number(value));
    return String(value);
  };
}

function ResultChart({ rows, columns, format }: { rows: ExplorerRow[]; columns: ExplorerColumn[]; format: ReturnType<typeof useCellFormatter> }) {
  const t = useTranslations("dataExplorer.results");
  const memberLabel = useMemberLabel();
  const dimensions = columns.filter((c) => c.kind === "dimension");
  const measures = columns.filter((c) => c.kind === "measure");
  const [picked, setPicked] = useState("");
  const measure = measures.find((m) => m.member === picked) ?? measures[0];
  if (!measure || dimensions.length === 0 || rows.length < 2) return null;

  const data = rows.slice(0, CHART_ROWS).map((row, index) => ({
    id: index,
    label: dimensions.map((c) => format(c, row)).join(" · "),
    value: row[measure.key] === null ? null : Number(row[measure.key]),
    text: format(measure, row),
  }));

  return (
    <div className="space-y-3 rounded-2xl border border-neutral-800 bg-[var(--gcs-surface)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-neutral-50">{t("chartTitle", { measure: memberLabel(measure.member), count: data.length })}</h2>
        {measures.length > 1 && (
          <PublicSelect value={measure.member} onChange={setPicked} options={measures.map((m) => ({ value: m.member, label: memberLabel(m.member) }))} />
        )}
      </div>
      {/* Charts are read left to right in every locale. */}
      <div dir="ltr" style={{ height: data.length * BAR_STEP_PX + 40 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#262626" horizontal={false} />
            <XAxis type="number" tick={AXIS_TICK} tickLine={false} axisLine={false} />
            {/* Keyed by row: two rows can share a label. */}
            <YAxis
              type="category"
              dataKey="id"
              width={150}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={{ stroke: "#404040" }}
              interval={0}
              tickFormatter={(id: number) => {
                const text = data[id]?.label ?? "";
                return text.length > 22 ? `${text.slice(0, 21)}…` : text;
              }}
            />
            <Tooltip
              cursor={{ fill: "#ffffff", opacity: 0.04 }}
              content={({ active, payload }) => {
                const item = active ? (payload?.[0]?.payload as (typeof data)[number] | undefined) : undefined;
                if (!item) return null;
                return (
                  <div className="rounded-lg border border-neutral-700 bg-[var(--gcs-surface-2)] px-3 py-2 text-xs shadow-xl">
                    <p className="text-neutral-400">{item.label}</p>
                    <p className="font-semibold text-neutral-50">{item.text}</p>
                  </div>
                );
              }}
            />
            <Bar dataKey="value" fill="#e4ae22" radius={[0, 4, 4, 0]} barSize={16} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function ExplorerResults({ result, pending }: { result: ExplorerResult | null; pending: boolean }) {
  const t = useTranslations("dataExplorer");
  const memberLabel = useMemberLabel();
  const format = useCellFormatter(result?.status === "ok" ? result.granularity : null);

  if (pending) {
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-3 rounded-2xl border border-neutral-800 bg-[var(--gcs-surface)] px-6 py-16 text-sm text-neutral-400"
      >
        <Loader2 className="size-5 animate-spin text-[#e4ae22]" />
        {t("results.loading")}
      </div>
    );
  }
  if (!result || result.status === "invalid") return null;
  if (result.status === "error") {
    return (
      <div role="alert" className="rounded-2xl border border-red-500/30 bg-red-500/10 px-5 py-4 text-sm text-red-300">
        <p>{t(`errors.${result.code}`)}</p>
        {result.requestId && <p className="mt-1 text-xs text-red-300/70">{t("errors.reference", { id: result.requestId })}</p>}
      </div>
    );
  }

  const { rows, columns, truncated } = result;
  if (rows.length === 0) {
    return (
      <div className="space-y-2">
        <CopyQuery query={result.query} />
        <p className="rounded-2xl border border-neutral-800 bg-[var(--gcs-surface)] px-6 py-12 text-center text-sm text-neutral-400">{t("results.empty")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* The chart keeps no choice from the previous query. */}
      <ResultChart key={columns.map((c) => c.key).join()} rows={rows} columns={columns} format={format} />
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-neutral-500">{t(truncated ? "results.truncated" : "results.rowCount", { count: rows.length })}</p>
          <CopyQuery query={result.query} />
        </div>
        <div className="max-h-[70vh] overflow-auto rounded-2xl border border-neutral-800">
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-[var(--gcs-surface-2)]">
              <tr>
                {columns.map((column) => (
                  <th
                    key={column.key}
                    className={`px-4 py-2.5 text-[11.5px] font-semibold tracking-wide whitespace-nowrap text-neutral-500 uppercase ${column.kind === "measure" ? "text-end" : "text-start"}`}
                  >
                    {memberLabel(column.member)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index} className="border-t border-neutral-800 transition-colors hover:bg-white/[0.03]">
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={`px-4 py-2 whitespace-nowrap text-neutral-200 ${column.kind === "measure" ? "text-end tabular-nums" : "text-start"}`}
                    >
                      {format(column, row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
