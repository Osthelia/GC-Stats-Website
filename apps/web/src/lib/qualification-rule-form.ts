/**
 * GC-Stats - qualification-rule-form
 *
 * The state of the qualification rule form, and its conversion to the server action input.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { QualificationRuleInput } from "@/actions/admin-bracket-qualifications";
import type { AdminQualificationRule } from "@/lib/admin-bracket-qualifications";
import { DEFAULT_QUALIFICATION_COLOR, type QualificationColor } from "@/lib/qualification-color";

export type QualificationDestinationState = {
  destinationKind: "container" | "placement";
  destinationTournament: { id: number; name: string } | null;
  destinationContainerId: number | null;
  placement: string;
  placementTo: string;
  points: string;
  cashPrizeAmount: string;
  cashPrizeCurrency: string;
};

export const EMPTY_QUALIFICATION_DESTINATION: QualificationDestinationState = {
  destinationKind: "placement",
  destinationTournament: null,
  destinationContainerId: null,
  placement: "",
  placementTo: "",
  points: "",
  cashPrizeAmount: "",
  cashPrizeCurrency: "",
};

/** `source` is "group:{containerId}" or "match:{matchId}". The outcome only applies to a match. */
export type QualificationRuleFormState = {
  source: string | null;
  outcome: "winner" | "loser" | null;
  rankFrom: string;
  rankTo: string;
  color: QualificationColor;
  destination: QualificationDestinationState;
};

export const EMPTY_QUALIFICATION_FORM: QualificationRuleFormState = {
  source: null,
  outcome: null,
  rankFrom: "",
  rankTo: "",
  color: DEFAULT_QUALIFICATION_COLOR,
  destination: EMPTY_QUALIFICATION_DESTINATION,
};

export function qualificationFormFromRule(rule: AdminQualificationRule): QualificationRuleFormState {
  const { source, destination } = rule;
  const base: QualificationRuleFormState =
    source.kind === "rank"
      ? {
          ...EMPTY_QUALIFICATION_FORM,
          source: `group:${source.containerId}`,
          rankFrom: String(source.rankFrom),
          rankTo: String(source.rankTo),
          color: source.color,
        }
      : { ...EMPTY_QUALIFICATION_FORM, source: `match:${source.matchId}`, outcome: source.outcome };
  if (destination.kind === "container") {
    return {
      ...base,
      destination: {
        ...EMPTY_QUALIFICATION_DESTINATION,
        destinationKind: "container",
        destinationTournament: { id: destination.tournamentId, name: destination.tournamentName },
        destinationContainerId: destination.containerId,
      },
    };
  }
  return {
    ...base,
    destination: {
      ...EMPTY_QUALIFICATION_DESTINATION,
      destinationKind: "placement",
      placement: String(destination.placement),
      placementTo: destination.placementTo > destination.placement ? String(destination.placementTo) : "",
      points: destination.points !== null ? String(destination.points) : "",
      cashPrizeAmount: destination.cashPrizeAmount ?? "",
      cashPrizeCurrency: destination.cashPrizeCurrency ?? "",
    },
  };
}

export function qualificationFormInput(form: QualificationRuleFormState): QualificationRuleInput {
  const [kind, id] = form.source?.split(":") ?? [];
  const { destinationTournament, destinationContainerId, ...destination } = form.destination;
  return {
    sourceKind: kind === "match" ? "match" : "rank",
    sourceContainerId: kind === "group" ? Number(id) : null,
    rankFrom: form.rankFrom,
    rankTo: form.rankTo,
    color: form.color,
    sourceMatchId: kind === "match" ? Number(id) : null,
    outcome: kind === "match" ? form.outcome : null,
    ...destination,
    destinationTournamentId: destinationTournament?.id ?? null,
    destinationContainerId,
  };
}
