/**
 * GC-Stats - org-profile-form
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { Textarea } from "@osthelia/dashboard-ui/components/textarea";
import { AdminField } from "@/components/admin/admin-field";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { CountrySelect } from "@/components/admin/country-select";
import { CountryFlag } from "@/components/admin/country-flag";
import { updateDashboardOrganizationProfile, type OrganizationProfileFieldErrors } from "@/actions/dashboard-organizations";
import type { AdminOrganizationProfile } from "@/lib/admin-organizations";
import { ORGANIZATION_TAGS } from "@/lib/organization-tags";
import { ORGANIZATION_SOCIAL_KEYS } from "@/lib/organization-profile-validation";
import { cn } from "@/lib/utils";

/** Read-only display for a member without organization.profile.edit: the full form only mounts once someone can actually save it, see components/dashboard/org-profile-form.tsx canEdit prop. */
function ReadOnlyProfile({ organization }: { organization: AdminOrganizationProfile }) {
  const t = useTranslations("admin.organizations.edit");
  const tTags = useTranslations("admin.organizations.tagOptions");

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
      <AdminSectionCard title={t("sectionProfile")} contentClassName="flex flex-col gap-3 text-sm">
        <div className="flex items-center gap-2">
          <CountryFlag code={organization.countryCode} secondaryCode={organization.secondaryCountryCode} className="size-4" />
          <span className="font-medium">{organization.name}</span>
        </div>
        <p className="text-muted-foreground">@{organization.slug}</p>
        {organization.bio && <p className="whitespace-pre-line text-muted-foreground">{organization.bio}</p>}
        <div className="flex flex-wrap gap-1.5">
          {organization.tags.map((tag) => (
            <Badge key={tag} variant="outline">
              {tTags(tag)}
            </Badge>
          ))}
        </div>
      </AdminSectionCard>
      <AdminSectionCard title={t("sectionSocials")} contentClassName="flex flex-col gap-1.5 text-sm">
        {organization.liquipediaLink && (
          <div className="flex justify-between gap-2">
            <span className="text-muted-foreground">{t("fieldLiquipedia")}</span>
            <span className="truncate">{organization.liquipediaLink}</span>
          </div>
        )}
        {ORGANIZATION_SOCIAL_KEYS.filter((k) => organization.socials[k]).map((k) => (
          <div key={k} className="flex justify-between gap-2">
            <span className="text-muted-foreground">{t(`socialLabels.${k}`)}</span>
            <span className="truncate">{organization.socials[k]}</span>
          </div>
        ))}
      </AdminSectionCard>
    </div>
  );
}

export function OrgProfileForm({ organization, canEdit }: { organization: AdminOrganizationProfile; canEdit: boolean }) {
  const t = useTranslations("admin.organizations.edit");
  const tDash = useTranslations("dashboard.profile");
  const tTags = useTranslations("admin.organizations.tagOptions");
  const [isPending, startTransition] = useTransition();
  const [errors, setErrors] = useState<OrganizationProfileFieldErrors>({});

  const [name, setName] = useState(organization.name);
  const [slug, setSlug] = useState(organization.slug);
  const [countryCode, setCountryCode] = useState(organization.countryCode ?? "");
  const [secondaryCountryCode, setSecondaryCountryCode] = useState(organization.secondaryCountryCode ?? "");
  const [bio, setBio] = useState(organization.bio ?? "");
  const [liquipediaLink, setLiquipediaLink] = useState(organization.liquipediaLink ?? "");
  const [socials, setSocials] = useState<Record<string, string>>(organization.socials);
  const [tags, setTags] = useState<string[]>(organization.tags);

  if (!canEdit) {
    return (
      <div className="flex flex-col gap-3">
        <p className="rounded-xl border border-dashed border-border/60 bg-muted/30 px-4 py-3 text-sm text-muted-foreground">{tDash("readOnlyHint")}</p>
        <ReadOnlyProfile organization={organization} />
      </div>
    );
  }

  function handleSave() {
    setErrors({});
    startTransition(async () => {
      const result = await updateDashboardOrganizationProfile(organization.id, {
        name,
        slug,
        countryCode,
        secondaryCountryCode,
        bio,
        liquipediaLink,
        socials,
        tags,
      });
      if (!result.ok) {
        setErrors(result.fieldErrors);
        toast.error(t("save"));
        return;
      }
      toast.success(t("saveSuccess"));
    });
  }

  const err = (field: keyof OrganizationProfileFieldErrors) => (errors[field] ? t(`error.${errors[field]}`) : undefined);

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
            <AdminField label={t("fieldName")} htmlFor="dashboard-org-name" required error={err("name")}>
              <Input id="dashboard-org-name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} />
            </AdminField>

            <AdminField label={t("fieldSlug")} htmlFor="dashboard-org-slug" required hint={t("fieldSlugHint")} error={err("slug")}>
              <Input id="dashboard-org-slug" value={slug} onChange={(e) => setSlug(e.target.value)} aria-invalid={!!errors.slug} />
            </AdminField>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <AdminField label={t("fieldCountry")} htmlFor="dashboard-org-country" error={err("countryCode")}>
                <CountrySelect
                  id="dashboard-org-country"
                  value={countryCode}
                  onChange={setCountryCode}
                  placeholder={t("fieldCountryPlaceholder")}
                  clearLabel={t("fieldCountryClear")}
                  invalid={!!errors.countryCode}
                />
              </AdminField>
              <AdminField label={t("fieldSecondaryCountry")} htmlFor="dashboard-org-secondary-country" error={err("secondaryCountryCode")}>
                <CountrySelect
                  id="dashboard-org-secondary-country"
                  value={secondaryCountryCode}
                  onChange={setSecondaryCountryCode}
                  placeholder={t("fieldCountryPlaceholder")}
                  clearLabel={t("fieldCountryClear")}
                  invalid={!!errors.secondaryCountryCode}
                />
              </AdminField>
            </div>

            <AdminField label={t("fieldLiquipedia")} htmlFor="dashboard-org-liquipedia" error={err("liquipediaLink")}>
              <Input
                id="dashboard-org-liquipedia"
                value={liquipediaLink}
                onChange={(e) => setLiquipediaLink(e.target.value)}
                aria-invalid={!!errors.liquipediaLink}
              />
            </AdminField>

            <AdminField label={t("fieldBio")} htmlFor="dashboard-org-bio" error={err("bio")}>
              <Textarea id="dashboard-org-bio" value={bio} onChange={(e) => setBio(e.target.value)} rows={4} maxLength={2000} aria-invalid={!!errors.bio} />
            </AdminField>
          </AdminSectionCard>
        </div>

        <div className="flex flex-col gap-6">
          <AdminSectionCard title={t("sectionSocials")} contentClassName="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {ORGANIZATION_SOCIAL_KEYS.map((key) => (
              <AdminField
                key={key}
                label={t(`socialLabels.${key}`)}
                htmlFor={`dashboard-org-social-${key}`}
                error={errors.socials?.[key] ? t(`error.${errors.socials[key]}`) : undefined}
              >
                <Input
                  id={`dashboard-org-social-${key}`}
                  value={socials[key] ?? ""}
                  onChange={(e) => setSocials((prev) => ({ ...prev, [key]: e.target.value }))}
                  aria-invalid={!!errors.socials?.[key]}
                />
              </AdminField>
            ))}
          </AdminSectionCard>

          <AdminSectionCard title={t("sectionTags")} description={t("tagsHint")} contentClassName="flex flex-col gap-2">
            <div className="flex flex-wrap gap-1.5">
              {ORGANIZATION_TAGS.map((tag) => {
                const active = tags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setTags((prev) => (active ? prev.filter((v) => v !== tag) : [...prev, tag]))}
                    aria-pressed={active}
                    className="cursor-pointer rounded-full transition-all hover:opacity-80 active:scale-95"
                  >
                    <Badge variant={active ? "default" : "outline"} className={cn(!active && "text-muted-foreground")}>
                      {tTags(tag)}
                    </Badge>
                  </button>
                );
              })}
            </div>
            {err("tags") && (
              <p role="alert" className="text-xs text-destructive">
                {err("tags")}
              </p>
            )}
          </AdminSectionCard>
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={isPending}>
          {isPending && <Spinner />}
          {isPending ? t("saving") : t("save")}
        </Button>
      </div>
    </form>
  );
}
