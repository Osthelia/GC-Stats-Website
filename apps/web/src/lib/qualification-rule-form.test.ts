/**
 * GC-Stats - qualification-rule-form.test
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { describe, expect, it } from "vitest";
import { EMPTY_QUALIFICATION_DESTINATION, EMPTY_QUALIFICATION_FORM, qualificationFormInput } from "./qualification-rule-form";

const form = { ...EMPTY_QUALIFICATION_FORM, rankFrom: "1", rankTo: "2" };

describe("qualificationFormInput", () => {
  it("reads a group source and ignores the outcome", () => {
    expect(qualificationFormInput({ ...form, source: "group:12", outcome: "winner" })).toMatchObject({
      sourceKind: "rank",
      sourceContainerId: 12,
      sourceMatchId: null,
      outcome: null,
    });
  });

  it("reads a match source with its outcome", () => {
    expect(qualificationFormInput({ ...form, source: "match:7", outcome: "loser" })).toMatchObject({
      sourceKind: "match",
      sourceContainerId: null,
      sourceMatchId: 7,
      outcome: "loser",
    });
  });

  it("leaves an empty source to the server validation", () => {
    expect(qualificationFormInput(form)).toMatchObject({ sourceKind: "rank", sourceContainerId: null });
  });

  it("sends the destination tournament and container", () => {
    const destination = {
      ...EMPTY_QUALIFICATION_DESTINATION,
      destinationKind: "container" as const,
      destinationTournament: { id: 5, name: "Major" },
      destinationContainerId: 9,
    };
    expect(qualificationFormInput({ ...form, destination })).toMatchObject({
      destinationKind: "container",
      destinationTournamentId: 5,
      destinationContainerId: 9,
    });
  });
});
