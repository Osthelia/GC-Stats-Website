/**
 * GC-Stats - org-roles-explainer
 *
 * "How it works" panel of the Roles and permissions page: what one account
 * can do, from the roles it holds, the organization's ceiling and its team link.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Explainer, ExplainerChoices, ExplainerLink, ExplainerStep, ExplainerVerdict } from "@osthelia/dashboard-ui/components/explainer";

export type RoleExample = { userId: string; name: string; isOwner: boolean; roleNames: string[]; permissions: string[] };

export function OrgRolesExplainer({ examples, isTeamLinked }: { examples: RoleExample[]; isTeamLinked: boolean }) {
  const t = useTranslations("dashboard.rolesExplainer");
  const tEdit = useTranslations("admin.organizations.edit");
  const [picked, setPicked] = useState<string | null>(null);
  const current = examples.find((example) => example.userId === picked) ?? examples[0];
  if (!current) return null;

  const roles = current.isOwner ? tEdit("role.owner") : current.roleNames.join(", ");
  const verdict = current.isOwner
    ? "owner"
    : current.roleNames.length > 1
      ? "union"
      : current.roleNames.length === 1
        ? "single"
        : isTeamLinked
          ? "noneLinked"
          : "none";

  return (
    <Explainer intro={t("intro")}>
      {examples.length > 1 && (
        <ExplainerChoices
          label={t("exampleWith")}
          value={current.userId}
          options={examples.map((example) => ({ value: example.userId, label: example.name }))}
          onValueChange={setPicked}
        />
      )}
      <div className="flex flex-col gap-4">
        <ExplainerStep eyebrow={t("accountStep")} title={current.name} description={t("accountHint")} />
        <ExplainerLink label={t("holds")} connected={!!roles} />
        <ExplainerStep eyebrow={t("rolesStep")} active={!!roles} title={roles || t("noRole")} description={t("rolesHint")} />
        <ExplainerLink label={t("gives")} connected={current.permissions.length > 0} />
        <ExplainerStep
          eyebrow={t("permissionsStep")}
          active={current.permissions.length > 0}
          title={t("permissionCount", { count: current.permissions.length })}
          description={t(isTeamLinked ? "ceilingLinked" : "ceiling")}
        >
          {current.permissions.map((permission) => (
            <Badge key={permission} variant="secondary">
              {tEdit(`accessPermissionNames.${permission.replace(/[^a-zA-Z0-9]/g, "_")}` as "role.owner")}
            </Badge>
          ))}
        </ExplainerStep>
      </div>
      <ExplainerVerdict>{t(`verdict.${verdict}`, { name: current.name })}</ExplainerVerdict>
    </Explainer>
  );
}
