/**
 * GC-Stats - news-relations-picker
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { XIcon } from "lucide-react";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { AdminField } from "@/components/admin/admin-field";
import { AdminRemoteSelect } from "@/components/admin/admin-remote-select";
import { searchDashboardTeams, searchDashboardPeople, searchDashboardTournaments } from "@/actions/dashboard-news";
import { useGame } from "@/lib/use-game";

export type EntityOption = { id: number; label: string };

export type NewsRelationsValue = { teams: EntityOption[]; people: EntityOption[]; tournaments: EntityOption[] };

/** Chips of the linked entries above a server searched select that adds to them. */
function RelationField({
  id,
  label,
  value,
  onChange,
  search,
}: {
  id: string;
  label: string;
  value: EntityOption[];
  onChange: (next: EntityOption[]) => void;
  search: (query: string) => Promise<EntityOption[]>;
}) {
  const t = useTranslations("dashboard.news.editor");

  return (
    <AdminField label={label} htmlFor={id}>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((entry) => (
            <Badge key={entry.id} variant="secondary" className="pr-1">
              {entry.label}
              <button
                type="button"
                onClick={() => onChange(value.filter((other) => other.id !== entry.id))}
                aria-label={`${t("relationsRemove")} ${entry.label}`}
                className="rounded-full p-0.5 outline-none hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring active:scale-90"
              >
                <XIcon className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}
      <AdminRemoteSelect
        id={id}
        value={null}
        search={async (query) => (await search(query)).map((entry) => ({ value: String(entry.id), label: entry.label }))}
        onChange={(option) => {
          if (option && !value.some((entry) => String(entry.id) === option.value)) {
            onChange([...value, { id: Number(option.value), label: option.label }]);
          }
        }}
        placeholder={t("relationsSearchPlaceholder")}
        searchPlaceholder={t("relationsSearchPlaceholder")}
        emptyLabel={t("relationsNoResults")}
      />
    </AdminField>
  );
}

export function NewsRelationsPicker({
  organizationId,
  value,
  onChange,
}: {
  organizationId: number | null;
  value: NewsRelationsValue;
  onChange: (next: NewsRelationsValue) => void;
}) {
  const game = useGame();
  const t = useTranslations("dashboard.news.editor");

  return (
    <div className="flex flex-col gap-4">
      <RelationField
        id="news-relations-teams"
        label={t("relationsTeams")}
        value={value.teams}
        onChange={(teams) => onChange({ ...value, teams })}
        search={async (q) => (await searchDashboardTeams(game, organizationId, q)).map((r) => ({ id: r.id, label: r.name }))}
      />
      <RelationField
        id="news-relations-people"
        label={t("relationsPeople")}
        value={value.people}
        onChange={(people) => onChange({ ...value, people })}
        search={async (q) => (await searchDashboardPeople(game, organizationId, q)).map((r) => ({ id: r.id, label: r.handle }))}
      />
      <RelationField
        id="news-relations-tournaments"
        label={t("relationsTournaments")}
        value={value.tournaments}
        onChange={(tournaments) => onChange({ ...value, tournaments })}
        search={async (q) => (await searchDashboardTournaments(game, organizationId, q)).map((r) => ({ id: r.id, label: r.name }))}
      />
    </div>
  );
}
