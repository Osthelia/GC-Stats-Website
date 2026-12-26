/**
 * GC-Stats - org-access-explainer
 *
 * "How it works" panel of the Members and Access pages, drawn with the
 * organization's own people. The actions are the pages' existing dialogs.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { LinkIcon, UserPlusIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Explainer, ExplainerChoices, ExplainerLink, ExplainerSection, ExplainerStep, ExplainerVerdict } from "@osthelia/dashboard-ui/components/explainer";
import { buildExplainerCases, type ExplainerCase, type ExplainerGrant, type ExplainerMember } from "@/lib/access-explainer";
import type { ExplainerRule } from "@/lib/access-explainer-data";

export function OrgAccessExplainer({
  organizationId,
  members,
  grants,
  rules,
  isOwner,
  linkGame,
  onLinkAccount,
  onGrantAccess,
}: {
  organizationId: number;
  members: ExplainerMember[];
  grants: ExplainerGrant[];
  rules: ExplainerRule[];
  isOwner: boolean;
  /** The game whose members onLinkAccount can link. */
  linkGame?: string;
  /** Absent when the page cannot link accounts itself: the panel then points to the Members page. */
  onLinkAccount?: (member: ExplainerMember) => void;
  /** Absent when the actor may not grant access. */
  onGrantAccess?: (account: { userId: string; username: string | null }) => void;
}) {
  const t = useTranslations("dashboard.explainer");
  const tRole = useTranslations("admin.organizations.edit");
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  const cases = buildExplainerCases(members, grants);
  const current: ExplainerCase | undefined = cases.find((entry) => entry.key === picked) ?? cases[0];
  const title = (role: string) => tRole(`role.${role}` as "role.owner");
  const accessRoles = (grant: ExplainerGrant) => (grant.isOwner ? tRole("role.owner") : grant.roleNames.join(", ") || "-");

  // Another game's member is linked from that game's Members page.
  const canLinkHere = !!onLinkAccount && current?.member?.game === linkGame;

  // The panel closes first so the dialog does not open behind it.
  const act = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  return (
    <Explainer intro={t("intro")} open={open} onOpenChange={setOpen}>
      {!current ? (
        <p className="rounded-lg border border-dashed px-3.5 py-3 text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <>
          {cases.length > 1 && (
            <ExplainerChoices
              label={t("exampleWith")}
              value={current.key}
              options={cases.map((entry) => ({ value: entry.key, label: entry.name }))}
              onValueChange={setPicked}
            />
          )}
          <div className="flex flex-col gap-4">
            <ExplainerStep
              eyebrow={t("memberStep")}
              active={!!current.member}
              title={current.member ? t("memberTitle", { name: current.name, title: title(current.member.role) }) : t("notMember", { name: current.name })}
              description={current.member ? t("visible") : t("hidden")}
            />
            <ExplainerLink connected={!!current.account} label={current.account ? t("linked", { account: current.account.username ?? "?" }) : t("notLinked")}>
              {current.member && !current.account && canLinkHere && (
                <Button size="sm" onClick={act(() => onLinkAccount?.(current.member as ExplainerMember))}>
                  <LinkIcon />
                  {t("linkAccount")}
                </Button>
              )}
              {current.member && !current.account && !canLinkHere && (
                <Button asChild size="sm" variant="outline">
                  <Link href={`/dashboard/${organizationId}/${current.member.game}/members`}>{t("openMembers")}</Link>
                </Button>
              )}
            </ExplainerLink>
            <ExplainerStep
              eyebrow={t("accessStep")}
              active={!!current.grant}
              title={current.grant ? t("accessTitle", { role: accessRoles(current.grant) }) : t("noAccess")}
              description={current.grant ? t("canLogIn") : t("cannotLogIn")}
            >
              {current.account && !current.grant && onGrantAccess && (
                <Button size="sm" onClick={act(() => onGrantAccess(current.account as NonNullable<ExplainerCase["account"]>))}>
                  <UserPlusIcon />
                  {t("grantAccess")}
                </Button>
              )}
            </ExplainerStep>
          </div>
          <ExplainerVerdict>{t(`verdict.${current.situation}`, { name: current.name })}</ExplainerVerdict>
        </>
      )}

      <ExplainerSection title={t("ruleTitle")}>
        <p className="text-muted-foreground">{t("ruleText")}</p>
        {rules.length === 0 ? (
          <p>{t("noRule")}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {rules.map((rule) => (
              <li key={rule.memberRole}>{t("rule", { title: title(rule.memberRole), role: rule.accessRole })}</li>
            ))}
          </ul>
        )}
        {isOwner ? (
          <Button asChild size="sm" variant="outline">
            <Link href={`/dashboard/${organizationId}/permissions`}>{t("manageRules")}</Link>
          </Button>
        ) : (
          <p className="text-muted-foreground">{t("ownersOnly")}</p>
        )}
      </ExplainerSection>
    </Explainer>
  );
}
