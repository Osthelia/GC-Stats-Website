/**
 * GC-Stats - match-node
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";
import { useLocale, useTranslations } from "next-intl";
import { SquarePenIcon, CalendarClockIcon, Trash2Icon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { Button } from "@osthelia/dashboard-ui/components/button";
import type { EditorSlotSource } from "@/actions/admin-bracket-editor";
import { useDisplayTimezone } from "@/lib/site-settings";

export type MatchNodeData = {
  containerId: number;
  containerName: string;
  round: number;
  label: string | null;
  bestOf: number;
  invalid: boolean;
  slotA: EditorSlotSource;
  slotB: EditorSlotSource;
  slotALabel: string;
  slotBLabel: string;
  entrantOptions: { id: number; displayName: string; seed: number | null }[];
  onSetSlot: (slot: "a" | "b", source: EditorSlotSource) => void;
  onDelete: () => void;
  readOnly: boolean;
  /** Edit-match link (null for a not-yet-saved node created client-side in the editor — it has no matchId to link to until saved). */
  matchHref: string | null;
  scheduledAt: string | null;
};

const ENTRANT_BYE = "bye";
const ENTRANT_UNSET = "unset";

function SlotRow({
  slot,
  source,
  label,
  entrantOptions,
  onSetSlot,
  readOnly,
}: {
  slot: "a" | "b";
  source: EditorSlotSource;
  label: string;
  entrantOptions: MatchNodeData["entrantOptions"];
  onSetSlot: MatchNodeData["onSetSlot"];
  readOnly: boolean;
}) {
  const t = useTranslations("admin.tournaments.editor");
  const tEntrants = useTranslations("admin.tournaments.entrants");
  const tMatches = useTranslations("admin.tournaments.matches");

  if (source.type === "edge") {
    return <div className="truncate rounded bg-muted px-2 py-1 text-xs text-muted-foreground">{label}</div>;
  }

  if (readOnly) {
    return <div className="truncate rounded bg-muted px-2 py-1 text-xs">{source.type === "bye" ? t("byeLabel") : label}</div>;
  }

  const options = [
    { value: ENTRANT_UNSET, label: t("tbdLabel") },
    { value: ENTRANT_BYE, label: t("byeLabel") },
    ...entrantOptions.map((e) => ({ value: String(e.id), label: e.seed !== null ? `#${e.seed} ${e.displayName}` : e.displayName })),
  ];

  return (
    <AdminSelectField
      value={source.type === "entrant" ? String(source.entrantId) : source.type === "bye" ? ENTRANT_BYE : ENTRANT_UNSET}
      options={options}
      onValueChange={(id) => {
        if (id === ENTRANT_UNSET) onSetSlot(slot, { type: "unset" });
        else if (id === ENTRANT_BYE) onSetSlot(slot, { type: "bye" });
        else onSetSlot(slot, { type: "entrant", entrantId: Number(id) });
      }}
      labels={{ search: tEntrants("fieldTeamSearchPlaceholder"), empty: tEntrants("fieldTeamNoResults") }}
      aria-label={tMatches(slot === "a" ? "columnEntrantA" : "columnEntrantB")}
      className="nodrag nopan [&>button]:h-7 [&>button]:rounded-lg [&>button]:px-2 [&>button]:text-xs"
    />
  );
}

export function MatchNode({ data }: NodeProps & { data: MatchNodeData }) {
  const t = useTranslations("admin.tournaments.editor");
  const locale = useLocale();
  const timeZone = useDisplayTimezone();
  const scheduledLabel = data.scheduledAt
    ? new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(data.scheduledAt))
    : null;

  return (
    <div className={cn("w-56 rounded-lg border bg-card p-2 shadow-sm", data.invalid && "border-destructive ring-2 ring-destructive/40")}>
      <Handle type="target" position={Position.Left} id="a" className="!size-3" style={{ top: "38%" }} />
      <Handle type="target" position={Position.Left} id="b" className="!size-3" style={{ top: "72%" }} />

      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="truncate text-[11px] font-medium text-muted-foreground">
          {data.containerName} · {t("roundLabel", { round: data.round })}
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          {data.invalid && <span className="text-[10px] font-semibold text-destructive">{t("invalidBadge")}</span>}
          {data.matchHref && (
            <Link href={data.matchHref} className="nodrag text-muted-foreground hover:text-foreground" title={t("editMatchLink")}>
              <SquarePenIcon className="size-3.5" />
            </Link>
          )}
          {!data.readOnly && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="nodrag cursor-pointer text-muted-foreground hover:text-destructive"
              title={t("deleteMatchButton")}
              aria-label={t("deleteMatchButton")}
              onClick={data.onDelete}
            >
              <Trash2Icon className="size-3.5" />
            </Button>
          )}
        </div>
      </div>
      {data.label && <div className="mb-1 truncate text-xs font-semibold">{data.label}</div>}

      <div className="flex flex-col gap-1">
        <SlotRow
          slot="a"
          source={data.slotA}
          label={data.slotALabel}
          entrantOptions={data.entrantOptions}
          onSetSlot={data.onSetSlot}
          readOnly={data.readOnly}
        />
        <SlotRow
          slot="b"
          source={data.slotB}
          label={data.slotBLabel}
          entrantOptions={data.entrantOptions}
          onSetSlot={data.onSetSlot}
          readOnly={data.readOnly}
        />
      </div>

      {scheduledLabel && (
        <div className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
          <CalendarClockIcon className="size-3" />
          {scheduledLabel}
        </div>
      )}

      <Handle type="source" position={Position.Right} id="winner" style={{ top: "38%" }} className="!size-3 !bg-emerald-500" />
      <Handle type="source" position={Position.Right} id="loser" style={{ top: "72%" }} className="!size-3 !bg-rose-500" />
    </div>
  );
}
