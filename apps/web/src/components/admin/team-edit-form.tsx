/**
 * GC-Stats - team-edit-form
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { Switch } from "@osthelia/dashboard-ui/components/switch";
import { Textarea } from "@osthelia/dashboard-ui/components/textarea";
import { AdminField } from "@/components/admin/admin-field";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { CountrySelect } from "@/components/admin/country-select";
import { useDuplicateWarning } from "@/components/admin/duplicate-warning-dialog";
import { OrganizationPicker } from "@/components/admin/organization-picker";
import { TagsInput } from "@/components/admin/tags-input";
import { findTeamsWithShortName, updateTeamProfile, type TeamProfileFieldErrors } from "@/actions/admin-teams";
import type { AdminTeamProfile } from "@/lib/admin-teams";
import { useGame } from "@/lib/use-game";
import { gameHasVlr } from "@gc-stats/db/game";

const SOCIAL_KEYS = ["twitter", "twitch", "instagram", "youtube", "tiktok", "discord", "website"] as const;

/** Profile, socials and fan tags of a team, saved together. */
export function TeamEditForm({ team }: { team: AdminTeamProfile }) {
  const game = useGame();
  const t = useTranslations("admin.teams.edit");
  const tWarning = useTranslations("admin.duplicateWarning");
  const router = useRouter();
  const { confirmDuplicates, checking, dialog: duplicateDialog } = useDuplicateWarning();
  const [isPending, startTransition] = useTransition();
  const [errors, setErrors] = useState<TeamProfileFieldErrors>({});

  const [name, setName] = useState(team.name);
  const [shortName, setShortName] = useState(team.shortName ?? "");
  const [countryCode, setCountryCode] = useState(team.countryCode ?? "");
  const [secondaryCountryCode, setSecondaryCountryCode] = useState(team.secondaryCountryCode ?? "");
  const [bio, setBio] = useState(team.bio ?? "");
  const [vlrId, setVlrId] = useState(team.vlrId ? String(team.vlrId) : "");
  const [liquipediaLink, setLiquipediaLink] = useState(team.liquipediaLink ?? "");
  const [contactEmail, setContactEmail] = useState(team.contactEmail ?? "");
  const [organization, setOrganization] = useState<{ id: number; name: string } | null>(
    team.organizationId !== null ? { id: team.organizationId, name: team.organizationName ?? "" } : null,
  );
  const [isActive, setIsActive] = useState(team.isActive);
  const [socials, setSocials] = useState<Record<string, string>>(team.socials);
  const [tags, setTags] = useState<string[]>(team.tags);

  async function handleSave() {
    setErrors({});
    // Only a changed short name warns, so a known duplicate does not ask again on every save.
    if (shortName.trim().toLowerCase() !== (team.shortName ?? "").toLowerCase()) {
      const save = await confirmDuplicates({
        title: tWarning("shortNameTitle"),
        description: tWarning("shortNameDescription", { shortName: shortName.trim() }),
        findMatches: () => findTeamsWithShortName(game, shortName, team.id),
      });
      if (!save) return;
    }

    startTransition(async () => {
      const result = await updateTeamProfile(game, team.id, {
        name,
        shortName,
        countryCode,
        secondaryCountryCode,
        bio,
        vlrId,
        liquipediaLink,
        organizationId: organization?.id ?? null,
        isActive,
        socials,
        tags,
        contactEmail,
      });
      if (!result.ok) {
        setErrors(result.fieldErrors);
        toast.error(t("saveError"));
        return;
      }
      router.refresh();
      toast.success(t("saveSuccess"));
    });
  }

  const err = (field: keyof TeamProfileFieldErrors) => (errors[field] ? t(`error.${errors[field]}`) : undefined);

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        handleSave();
      }}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-6">
          <AdminSectionCard title={t("sectionProfile")} contentClassName="flex flex-col gap-4">
            <AdminField label={t("fieldName")} htmlFor="team-name" required error={err("name")}>
              <Input id="team-name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} />
            </AdminField>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <AdminField label={t("fieldShortName")} htmlFor="team-short-name" error={err("shortName")}>
                <Input id="team-short-name" value={shortName} onChange={(e) => setShortName(e.target.value)} maxLength={10} aria-invalid={!!errors.shortName} />
              </AdminField>
              {gameHasVlr(game) && (
                <AdminField label={t("fieldVlrId")} htmlFor="team-vlr-id" error={err("vlrId")}>
                  <Input id="team-vlr-id" inputMode="numeric" value={vlrId} onChange={(e) => setVlrId(e.target.value)} aria-invalid={!!errors.vlrId} />
                </AdminField>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <AdminField label={t("fieldCountry")} htmlFor="team-country" error={err("countryCode")}>
                <CountrySelect
                  id="team-country"
                  value={countryCode}
                  onChange={setCountryCode}
                  placeholder={t("fieldCountryPlaceholder")}
                  clearLabel={t("fieldCountryClear")}
                  invalid={!!errors.countryCode}
                />
              </AdminField>
              <AdminField label={t("fieldSecondaryCountry")} htmlFor="team-secondary-country" error={err("secondaryCountryCode")}>
                <CountrySelect
                  id="team-secondary-country"
                  value={secondaryCountryCode}
                  onChange={setSecondaryCountryCode}
                  placeholder={t("fieldCountryPlaceholder")}
                  clearLabel={t("fieldCountryClear")}
                  invalid={!!errors.secondaryCountryCode}
                />
              </AdminField>
            </div>

            <AdminField label={t("fieldLiquipedia")} htmlFor="team-liquipedia" error={err("liquipediaLink")}>
              <Input id="team-liquipedia" value={liquipediaLink} onChange={(e) => setLiquipediaLink(e.target.value)} aria-invalid={!!errors.liquipediaLink} />
            </AdminField>

            {game === "valorant" && (
              <AdminField label={t("fieldContactEmail")} htmlFor="team-contact-email" error={err("contactEmail")} hint={t("contactEmailHint")}>
                <Input
                  id="team-contact-email"
                  type="email"
                  maxLength={254}
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  aria-invalid={!!errors.contactEmail}
                />
              </AdminField>
            )}

            <AdminField label={t("fieldOrganization")} htmlFor="team-organization" error={err("organizationId")} hint={t("organizationHint")}>
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <OrganizationPicker
                    id="team-organization"
                    value={organization}
                    onChange={setOrganization}
                    placeholder={t("organizationPlaceholder")}
                    searchPlaceholder={t("organizationSearchPlaceholder")}
                    noResultsLabel={t("organizationNoResults")}
                    invalid={!!errors.organizationId}
                  />
                </div>
                {organization && (
                  <Button type="button" variant="outline" onClick={() => setOrganization(null)}>
                    {t("organizationClear")}
                  </Button>
                )}
              </div>
            </AdminField>

            <AdminField label={t("fieldBio")} htmlFor="team-bio" error={err("bio")}>
              <Textarea id="team-bio" value={bio} onChange={(e) => setBio(e.target.value)} rows={4} maxLength={2000} aria-invalid={!!errors.bio} />
            </AdminField>

            <label className="flex w-fit cursor-pointer items-center gap-3 text-sm font-medium">
              <Switch checked={isActive} onCheckedChange={setIsActive} />
              {t("fieldActive")}
            </label>
          </AdminSectionCard>
        </div>

        <div className="flex flex-col gap-6">
          <AdminSectionCard title={t("sectionSocials")} contentClassName="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {SOCIAL_KEYS.map((key) => (
              <AdminField
                key={key}
                label={key.charAt(0).toUpperCase() + key.slice(1)}
                htmlFor={`team-social-${key}`}
                hint={key === "discord" ? t("discordHint") : undefined}
                error={key === "discord" && errors.discord ? t(`error.${errors.discord}`) : undefined}
              >
                <Input
                  id={`team-social-${key}`}
                  value={socials[key] ?? ""}
                  onChange={(e) => setSocials((prev) => ({ ...prev, [key]: e.target.value }))}
                  aria-invalid={key === "discord" && !!errors.discord}
                />
              </AdminField>
            ))}
          </AdminSectionCard>

          <AdminSectionCard title={t("sectionTags")} description={t("tagsHint")}>
            <TagsInput
              value={tags}
              onChange={setTags}
              placeholder={t("tagsPlaceholder")}
              addLabel={t("tagsAdd")}
              emptyLabel={t("tagsEmpty")}
              removeLabel={t("tagsRemove")}
            />
          </AdminSectionCard>
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={isPending || checking}>
          {(isPending || checking) && <Spinner />}
          {t("save")}
        </Button>
      </div>
      {duplicateDialog}
    </form>
  );
}
