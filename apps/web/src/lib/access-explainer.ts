/**
 * GC-Stats - access-explainer
 *
 * Builds the examples of the "How it works" panel of the Members and Access
 * pages: one row per person, telling the public credit (member) apart from
 * the dashboard login (access).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { GameSlug } from "@gc-stats/db/game";

/** Ordered by how likely the reader is to have a question about it. */
export const EXPLAINER_SITUATIONS = ["noAccount", "noAccess", "both", "accessOnly"] as const;
export type ExplainerSituation = (typeof EXPLAINER_SITUATIONS)[number];

export type ExplainerMember = {
  personId: number;
  handle: string;
  role: string;
  isCurrent: boolean;
  linkedUserId: string | null;
  linkedUsername: string | null;
  game: GameSlug;
};

export type ExplainerGrant = { userId: string; username: string | null; isOwner: boolean; roleNames: string[] };

export type ExplainerCase = {
  key: string;
  situation: ExplainerSituation;
  name: string;
  member: ExplainerMember | null;
  account: { userId: string; username: string | null } | null;
  grant: ExplainerGrant | null;
};

/** One case per situation met in the organization. Past members are not members anymore. */
export function buildExplainerCases(members: ExplainerMember[], grants: ExplainerGrant[]): ExplainerCase[] {
  const grantByUser = new Map(grants.map((grant) => [grant.userId, grant]));
  const current = members.filter((member) => member.isCurrent);
  const cases: ExplainerCase[] = current.map((member) => {
    const account = member.linkedUserId ? { userId: member.linkedUserId, username: member.linkedUsername } : null;
    const grant = (account && grantByUser.get(account.userId)) || null;
    const situation = grant ? "both" : account ? "noAccess" : "noAccount";
    return { key: `member-${member.game}-${member.personId}`, situation, name: member.handle, member, account, grant };
  });

  const memberUsers = new Set(current.map((member) => member.linkedUserId));
  for (const grant of grants) {
    if (memberUsers.has(grant.userId)) continue;
    cases.push({ key: `access-${grant.userId}`, situation: "accessOnly", name: grant.username ?? "?", member: null, account: grant, grant });
  }

  return EXPLAINER_SITUATIONS.flatMap((situation) => cases.find((entry) => entry.situation === situation) ?? []);
}
