/**
 * GC-Stats - profile-settings
 *
 * The profile settings: the shared profile is saved at Osthelia ID, the fan teams stay GC-Stats' own.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useProfile } from "@osthelia/auth/react";
import { useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import { getMyFanTeams, updateMyFanTeams } from "@/actions/user-profile";
import { refreshProfileCopy } from "@/actions/osthelia-profile";
import { DiscordIcon, TwitchIcon, XIcon, InstagramIcon, YoutubeIcon, TiktokIcon } from "@/components/icons/brand-icons";
import { PublicSelect } from "@/components/forms/public-select";
import { FanTeamField, type FanTeamState } from "@/components/settings/profile-settings-form";
import { SettingsCard } from "@/components/settings/settings-card";
import { useRouter } from "@/i18n/navigation";
import { socialsFromForm, socialsToForm } from "@/lib/osthelia-socials";
import { pronounLabelKey } from "@/lib/user-pronouns";
import { PRONOUN_OPTIONS, USER_SOCIAL_KEYS, validateUserProfileInput, type UserProfileFieldErrors } from "@/lib/user-profile-validation";
import { GAMES, type GameSlug } from "@gc-stats/db/game";
import { OstheliaAuth, useErrorText } from "./osthelia-auth";
import { inputClass, primaryButtonClass } from "./styles";

const SOCIAL_META: Record<(typeof USER_SOCIAL_KEYS)[number], { label: string; icon: (props: { className?: string }) => React.ReactNode }> = {
  twitter: { label: "Twitter / X", icon: XIcon },
  twitch: { label: "Twitch", icon: TwitchIcon },
  instagram: { label: "Instagram", icon: InstagramIcon },
  youtube: { label: "YouTube", icon: YoutubeIcon },
  tiktok: { label: "TikTok", icon: TiktokIcon },
  discord: { label: "Discord", icon: DiscordIcon },
};

const USERNAME_CODES = [
  "USERNAME_TOO_SHORT",
  "USERNAME_TOO_LONG",
  "INVALID_USERNAME",
  "INVALID_DISPLAY_USERNAME",
  "USERNAME_IS_ALREADY_TAKEN",
  "USERNAME_IS_IMMUTABLE",
];

/** `games` are the games whose fan team can be picked: the public ones. */
export function ProfileSettings({ games }: { games: readonly GameSlug[] }) {
  return (
    <OstheliaAuth>
      <Form games={games} />
    </OstheliaAuth>
  );
}

function Form({ games }: { games: readonly GameSlug[] }) {
  const t = useTranslations("accountSettings.profile");
  const router = useRouter();
  const errorText = useErrorText();
  const { profile, pictures, update, pending, error } = useProfile();

  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [pronouns, setPronouns] = useState("");
  const [bio, setBio] = useState("");
  const [socials, setSocials] = useState<Record<string, string>>({});
  const [picture, setPicture] = useState<string>("");
  const [fanTeams, setFanTeams] = useState<Record<GameSlug, FanTeamState> | null>(null);
  const [fieldErrors, setFieldErrors] = useState<UserProfileFieldErrors>({});
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setName(profile.name);
    setUsername(profile.username ?? "");
    setPronouns(profile.pronouns ?? "");
    setBio(profile.bio ?? "");
    setSocials(socialsToForm(profile.socials));
  }, [profile]);

  useEffect(() => {
    const current = pictures?.find((choice) => choice.current);
    setPicture(current ? `${current.provider}:${current.id}` : "");
  }, [pictures]);

  useEffect(() => {
    void getMyFanTeams().then((loaded) =>
      setFanTeams(
        Object.fromEntries(
          GAMES.map((game) => {
            const { team, teamTag } = loaded[game];
            return [game, { team: team ? { id: team.id, label: team.name } : null, tags: team?.tags ?? [], tag: teamTag }];
          }),
        ) as Record<GameSlug, FanTeamState>,
      ),
    );
  }, []);

  const err = (field: string) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);

  // A value already stored that isn't one of the choices (free text, or from another site) stays selectable.
  const stored = profile?.pronouns;
  const pronounChoices = [...PRONOUN_OPTIONS, ...(stored && !(PRONOUN_OPTIONS as readonly string[]).includes(stored) ? [stored] : [])];
  const pronounOptions = [
    { value: "", label: t("pronounsNone") },
    ...pronounChoices.map((value) => {
      const key = pronounLabelKey(value);
      return { value, label: key ? t(`pronounsOption.${key}`) : value };
    }),
  ];

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!profile || !fanTeams) return;
    setStatus(null);

    const checked = validateUserProfileInput({ name, username, pronouns, bio, socials });
    if (Object.keys(checked.fieldErrors).length > 0) {
      setFieldErrors(checked.fieldErrors);
      return;
    }
    setFieldErrors({});
    setSaving(true);

    const [provider, id] = picture.split(/:(.*)/s);
    const usernameChanged = checked.username.toLowerCase() !== (profile.username ?? "").toLowerCase();
    const result = await update({
      name: checked.name,
      ...(usernameChanged ? { username: checked.username } : {}),
      pronouns: checked.pronouns,
      bio: checked.bio || null,
      socials: socialsFromForm(profile.socials, checked.socials),
      picture_account: picture ? { provider: provider as "discord", id: id ?? "" } : null,
    });
    if (result.error) {
      setSaving(false);
      if (result.error.code && USERNAME_CODES.includes(result.error.code)) setFieldErrors({ username: "invalid" });
      return;
    }

    const fan = await updateMyFanTeams(
      Object.fromEntries(GAMES.map((game) => [game, { teamId: fanTeams[game].team?.id ?? null, teamTag: fanTeams[game].tag }])) as Record<
        GameSlug,
        { teamId: number | null; teamTag: string }
      >,
    );
    await refreshProfileCopy();
    setSaving(false);
    if (!fan.ok) {
      setFieldErrors(fan.fieldErrors);
      return;
    }

    if (usernameChanged) {
      router.replace(`/user/${checked.username}`);
      return;
    }
    setStatus(t("success"));
  }

  // A username Osthelia ID refused is shown with its own text, not the generic one.
  const usernameError = error && error.code && USERNAME_CODES.includes(error.code) ? errorText(error) : err("username");
  const formError = error && !(error.code && USERNAME_CODES.includes(error.code)) ? errorText(error) : null;
  const ready = Boolean(profile && fanTeams);

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
      <SettingsCard heading={t("mainHeading")} description={t("mainDescription")}>
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-[13px] text-neutral-400">
              <span className="flex items-center gap-1">
                {t("nameLabel")}
                <span className="text-[#e08585]">*</span>
              </span>
              <input value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!fieldErrors.name} maxLength={255} className={inputClass} />
              {err("name") && <span className="text-[12px] text-[#e08585]">{err("name")}</span>}
            </label>

            <label className="flex flex-col gap-1.5 text-[13px] text-neutral-400">
              <span className="flex items-center gap-1">
                {t("usernameLabel")}
                <span className="text-[#e08585]">*</span>
              </span>
              <input value={username} onChange={(e) => setUsername(e.target.value)} aria-invalid={!!usernameError} maxLength={32} className={inputClass} />
              {usernameError ? (
                <span className="text-[12px] text-[#e08585]">{usernameError}</span>
              ) : (
                <span className="text-[11.5px] text-neutral-500">{t("usernameHint")}</span>
              )}
            </label>
          </div>

          <label className="flex max-w-[280px] flex-col gap-1.5 text-[13px] text-neutral-400">
            {t("pronounsLabel")}
            <PublicSelect value={pronouns} onChange={setPronouns} options={pronounOptions} />
            {err("pronouns") && <span className="text-[12px] text-[#e08585]">{err("pronouns")}</span>}
          </label>

          {pictures && pictures.length > 0 && (
            <fieldset className="flex flex-col gap-2 text-[13px] text-neutral-400">
              <legend className="mb-1.5">{t("pictureLabel")}</legend>
              <div className="flex flex-wrap gap-2.5">
                {[
                  { key: "", label: t("pictureNone"), src: null },
                  ...pictures.map((choice) => ({ key: `${choice.provider}:${choice.id}`, label: choice.username ?? choice.provider, src: choice.picture })),
                ].map((choice) => (
                  <label
                    key={choice.key}
                    className={`flex cursor-pointer items-center gap-2 rounded-[10px] border px-3 py-2 text-[13px] text-neutral-200 transition-colors ${picture === choice.key ? "border-[#e4ae22]/60 bg-[#e4ae22]/8" : "border-neutral-800 hover:border-neutral-700"}`}
                  >
                    <input
                      type="radio"
                      name="picture"
                      value={choice.key}
                      checked={picture === choice.key}
                      onChange={() => setPicture(choice.key)}
                      className="sr-only"
                    />
                    {choice.src && (
                      // A picture of a linked account, from its own host.
                      <img src={choice.src} alt="" className="h-7 w-7 rounded-full object-cover" referrerPolicy="no-referrer" />
                    )}
                    {choice.label}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {fanTeams &&
            games.map((game) => (
              <FanTeamField
                key={game}
                game={game}
                state={fanTeams[game]}
                onChange={(state) => setFanTeams((previous) => (previous ? { ...previous, [game]: state } : previous))}
                error={err(`teamTag.${game}`)}
              />
            ))}

          <label className="flex flex-col gap-1.5 text-[13px] text-neutral-400">
            {t("bioLabel")}
            <textarea value={bio} onChange={(e) => setBio(e.target.value)} aria-invalid={!!fieldErrors.bio} rows={4} maxLength={2000} className={inputClass} />
            {err("bio") && <span className="text-[12px] text-[#e08585]">{err("bio")}</span>}
          </label>
        </div>
      </SettingsCard>

      <SettingsCard heading={t("socialsHeading")}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {USER_SOCIAL_KEYS.map((key) => {
            const { label, icon: Icon } = SOCIAL_META[key];
            const errorKey = `socials.${key}`;
            return (
              <label key={key} className="flex flex-col gap-1.5 text-[13px] text-neutral-400">
                <span className="flex items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </span>
                <input
                  type="url"
                  value={socials[key] ?? ""}
                  onChange={(e) => setSocials((previous) => ({ ...previous, [key]: e.target.value }))}
                  aria-invalid={!!fieldErrors[errorKey]}
                  placeholder="https://"
                  className={inputClass}
                />
                {fieldErrors[errorKey] && <span className="text-[12px] text-[#e08585]">{t(`error.${fieldErrors[errorKey]}`)}</span>}
              </label>
            );
          })}
        </div>
      </SettingsCard>

      {formError && (
        <p role="alert" className="text-[13px] text-[#e08585]">
          {formError}
        </p>
      )}
      {status && <p className="text-[13px] text-[#7cc48a]">{status}</p>}

      <div className="flex items-center gap-3">
        <button type="submit" disabled={!ready || pending || saving} className={`${primaryButtonClass} px-5`}>
          {t("save")}
        </button>
      </div>
    </form>
  );
}
