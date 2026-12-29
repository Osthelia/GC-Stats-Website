/**
 * GC-Stats - edit-person-profile-dialog
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { CountrySelect } from "@/components/admin/country-select";
import { TagsInput } from "@/components/admin/tags-input";
import {
  getPersonProfileForOrganization,
  updatePersonProfileForOrganization,
  uploadPersonPhotoForOrganization,
  type OrgPersonProfileFieldErrors,
} from "@/actions/dashboard-organizations";
import { OrgLogoTile } from "@/components/dashboard/org-logo";
import { PersonPhotoDialog } from "@/components/change-request/person-photo-dialog";
import type { PhotoConsent } from "@/lib/change-request-fields";
import { PERSON_SOCIAL_KEYS } from "@/lib/person-social-keys";
import { useGame } from "@/lib/use-game";
import { gameHasVlr } from "@gc-stats/db/game";

const PRONOUN_VALUES = ["0", "1", "2", "3", "4"] as const;

/**
 * Dashboard-scoped profile editor for a roster person, gated by the
 * separate peopleEditProfile permission, mirrors admin's PlayerEditForm
 * but only the "Basic info"/"Advanced info" fields an organization is
 * allowed to touch (see updatePersonProfileForOrganization). A dialog
 * rather than a full page: this is opened from a member row, not its own
 * route (no dashboard page lists people outside the org roster).
 */
export function EditPersonProfileDialog({
  organizationId,
  personId,
  handle,
  onSaved,
}: {
  organizationId: number;
  personId: number;
  handle: string;
  onSaved: (handle: string) => void;
}) {
  const game = useGame();
  const t = useTranslations("dashboard.members");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<OrgPersonProfileFieldErrors>({});

  const [editHandle, setEditHandle] = useState(handle);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [countryCode, setCountryCode] = useState("");
  const [pronouns, setPronouns] = useState("");
  const [vlrId, setVlrId] = useState("");
  const [liquipediaLink, setLiquipediaLink] = useState("");
  const [aliases, setAliases] = useState<string[]>([]);
  const [socials, setSocials] = useState<Record<string, string>>({});
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoConsent, setPhotoConsent] = useState<PhotoConsent | null>(null);
  const [photoDialogOpen, setPhotoDialogOpen] = useState(false);

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview(null);
      return;
    }
    const url = URL.createObjectURL(photoFile);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setFieldErrors({});
    setPhotoFile(null);
    getPersonProfileForOrganization(game, organizationId, personId).then((profile) => {
      if (!profile) {
        setOpen(false);
        return;
      }
      setEditHandle(profile.handle);
      setFirstName(profile.firstName);
      setLastName(profile.lastName);
      setCountryCode(profile.countryCode);
      setPronouns(profile.pronouns);
      setVlrId(profile.vlrId);
      setLiquipediaLink(profile.liquipediaLink);
      setAliases(profile.aliases);
      setSocials(profile.socials);
      setPhotoUrl(profile.photoUrl);
      setLoading(false);
    });
  }, [game, open, organizationId, personId]);

  function handleSave() {
    setFieldErrors({});
    startTransition(async () => {
      if (photoFile) {
        const formData = new FormData();
        formData.set("file", photoFile);
        if (photoConsent) formData.set("photoConsent", photoConsent);
        const upload = await uploadPersonPhotoForOrganization(game, organizationId, personId, formData);
        if (!upload.ok) {
          setFieldErrors({ photo: upload.error });
          return;
        }
        setPhotoUrl(null);
        setPhotoFile(null);
        setPhotoConsent(null);
      }
      const result = await updatePersonProfileForOrganization(game, organizationId, personId, {
        handle: editHandle,
        firstName,
        lastName,
        countryCode,
        pronouns,
        vlrId,
        liquipediaLink,
        aliases,
        socials,
      });
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      setOpen(false);
      onSaved(editHandle.trim());
      toast.success(t("editProfileSuccess"));
    });
  }

  const err = (field: keyof OrgPersonProfileFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field] as string}` as "error.invalid") : undefined);

  return (
    <>
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)}>
        {t("editProfileButton")}
      </Button>
      {photoDialogOpen && (
        <PersonPhotoDialog
          variant="dashboard"
          onClose={() => setPhotoDialogOpen(false)}
          onConfirm={(file, consent) => {
            setPhotoFile(file);
            setPhotoConsent(consent);
            setFieldErrors((prev) => ({ ...prev, photo: undefined }));
            setPhotoDialogOpen(false);
          }}
        />
      )}
      <AdminFormDialog
        open={open}
        onOpenChange={setOpen}
        title={t("editProfileTitle", { handle })}
        description={t("editProfileDescription")}
        submitLabel={isPending ? t("editProfileSaving") : t("save")}
        cancelLabel={t("createPersonCancel")}
        onSubmit={handleSave}
        pending={isPending}
        submitDisabled={loading}
        size="lg"
      >
        {loading ? (
          <p className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
            <Spinner />
            {t("editProfileLoading")}
          </p>
        ) : (
          <div className="flex flex-col gap-5 py-2">
            <div className="flex flex-col gap-3">
              <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">{t("editProfileBasicSection")}</p>
              <AdminField label={t("editProfilePhotoLabel")} htmlFor="edit-person-photo" hint={t("editProfilePhotoNotes")} error={err("photo")}>
                <div className="flex items-center gap-3">
                  <OrgLogoTile name={editHandle || handle} logoUrl={photoPreview ?? photoUrl} className="size-20 rounded-lg border text-xl" />
                  <Button
                    id="edit-person-photo"
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isPending}
                    onClick={() => setPhotoDialogOpen(true)}
                    aria-invalid={!!fieldErrors.photo}
                  >
                    {photoPreview || photoUrl ? t("editProfilePhotoReplace") : t("editProfilePhotoChoose")}
                  </Button>
                </div>
              </AdminField>
              <AdminField label={t("editProfileHandleLabel")} htmlFor="edit-person-handle" required error={err("handle")}>
                <Input id="edit-person-handle" value={editHandle} onChange={(e) => setEditHandle(e.target.value)} aria-invalid={!!fieldErrors.handle} />
              </AdminField>
              <div className="grid grid-cols-2 gap-3">
                <AdminField label={t("editProfileFirstNameLabel")} htmlFor="edit-person-first-name">
                  <Input id="edit-person-first-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
                </AdminField>
                <AdminField label={t("editProfileLastNameLabel")} htmlFor="edit-person-last-name">
                  <Input id="edit-person-last-name" value={lastName} onChange={(e) => setLastName(e.target.value)} />
                </AdminField>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <AdminField label={t("editProfileCountryLabel")} htmlFor="edit-person-country" error={err("countryCode")}>
                  <CountrySelect
                    id="edit-person-country"
                    value={countryCode}
                    onChange={setCountryCode}
                    placeholder={t("createPersonCountryPlaceholder")}
                    clearLabel={t("createPersonCountryClear")}
                    invalid={!!fieldErrors.countryCode}
                  />
                </AdminField>
                <AdminField label={t("editProfilePronounsLabel")} htmlFor="edit-person-pronouns" error={err("pronouns")}>
                  <AdminSelectField
                    id="edit-person-pronouns"
                    searchable={false}
                    invalid={!!fieldErrors.pronouns}
                    options={[
                      { value: "none", label: t("editProfilePronounsNone") },
                      { value: PRONOUN_VALUES[0], label: t("editProfilePronounFeminine") },
                      { value: PRONOUN_VALUES[1], label: t("editProfilePronounMasculine") },
                      { value: PRONOUN_VALUES[2], label: t("editProfilePronounNeutral") },
                      { value: PRONOUN_VALUES[3], label: t("editProfilePronounFeminineNeutral") },
                      { value: PRONOUN_VALUES[4], label: t("editProfilePronounMasculineNeutral") },
                    ]}
                    value={pronouns || "none"}
                    onValueChange={(v) => setPronouns(v !== "none" ? v : "")}
                  />
                </AdminField>
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t pt-4">
              <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">{t("editProfileAdvancedSection")}</p>
              <div className="grid grid-cols-2 gap-3">
                {gameHasVlr(game) && (
                  <AdminField label={t("editProfileVlrIdLabel")} htmlFor="edit-person-vlr-id" error={err("vlrId")}>
                    <Input
                      id="edit-person-vlr-id"
                      inputMode="numeric"
                      value={vlrId}
                      onChange={(e) => setVlrId(e.target.value)}
                      aria-invalid={!!fieldErrors.vlrId}
                    />
                  </AdminField>
                )}
                <AdminField label={t("editProfileLiquipediaLabel")} htmlFor="edit-person-liquipedia" error={err("liquipediaLink")}>
                  <Input
                    id="edit-person-liquipedia"
                    value={liquipediaLink}
                    onChange={(e) => setLiquipediaLink(e.target.value)}
                    aria-invalid={!!fieldErrors.liquipediaLink}
                  />
                </AdminField>
              </div>

              <AdminField label={t("editProfileAliasesLabel")} htmlFor="edit-person-aliases">
                <TagsInput
                  value={aliases}
                  onChange={setAliases}
                  placeholder={t("editProfileAliasesPlaceholder")}
                  addLabel={t("editProfileAliasesAdd")}
                  emptyLabel={t("editProfileAliasesEmpty")}
                  removeLabel={t("editProfileAliasesRemove")}
                />
              </AdminField>

              <div className="grid grid-cols-2 gap-3">
                {PERSON_SOCIAL_KEYS.map((key) => (
                  <AdminField
                    key={key}
                    label={t(`socialLabels.${key}`)}
                    htmlFor={`edit-person-social-${key}`}
                    hint={key === "discord" ? t("discordIdHint") : undefined}
                    error={fieldErrors.socials?.[key] ? t(`error.${fieldErrors.socials[key]}` as "error.invalid") : undefined}
                  >
                    <Input
                      id={`edit-person-social-${key}`}
                      value={socials[key] ?? ""}
                      onChange={(e) => setSocials((prev) => ({ ...prev, [key]: e.target.value }))}
                      aria-invalid={!!fieldErrors.socials?.[key]}
                    />
                  </AdminField>
                ))}
              </div>
            </div>
          </div>
        )}
      </AdminFormDialog>
    </>
  );
}
