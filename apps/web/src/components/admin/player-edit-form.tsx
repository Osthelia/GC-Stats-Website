/**
 * GC-Stats - player-edit-form
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { DateInput } from "@osthelia/dashboard-ui/components/date-input";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { Switch } from "@osthelia/dashboard-ui/components/switch";
import { Textarea } from "@osthelia/dashboard-ui/components/textarea";
import { AdminField } from "@/components/admin/admin-field";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { CountrySelect } from "@/components/admin/country-select";
import { TagsInput } from "@/components/admin/tags-input";
import { GameMark } from "@/components/game-switch-tabs";
import { updatePlayerProfile, type PlayerProfileFieldErrors } from "@/actions/admin-players";
import type { AdminPlayerProfile } from "@/lib/admin-players";
import { MIN_BIRTH_DATE } from "@/lib/birthday";
import { PERSON_SOCIAL_KEYS } from "@/lib/person-social-keys";
import { useGame } from "@/lib/use-game";
import { GAME_INFO, gameHasVlr } from "@gc-stats/db/game";

const PRONOUN_VALUES = ["0", "1", "2", "3", "4"] as const;

/**
 * Profile of a person, saved in one go. The identity (name, country, pronouns, bio, aliases, socials) is shared by
 * every game of the person, the game card holds what belongs to the game of the page (VLR ID, PUUIDs...).
 */
export function PlayerEditForm({
  player,
  rightExtra,
}: {
  player: AdminPlayerProfile;
  /** Rendered in the right column, below the game card (Riot accounts, linked account, photo...). */
  rightExtra?: React.ReactNode;
}) {
  const game = useGame();
  const t = useTranslations("admin.players.edit");
  const [isPending, startTransition] = useTransition();
  const [errors, setErrors] = useState<PlayerProfileFieldErrors>({});
  const [errorValues, setErrorValues] = useState<{ puuid: string; handle?: string }>();

  const [handle, setHandle] = useState(player.handle);
  const [aliases, setAliases] = useState<string[]>(player.aliases);
  const [firstName, setFirstName] = useState(player.firstName ?? "");
  const [lastName, setLastName] = useState(player.lastName ?? "");
  const [countryCode, setCountryCode] = useState(player.countryCode ?? "");
  const [secondaryCountryCode, setSecondaryCountryCode] = useState(player.secondaryCountryCode ?? "");
  const [pronouns, setPronouns] = useState(player.pronouns !== null ? String(player.pronouns) : "");
  const [birthDate, setBirthDate] = useState(player.birthDate ?? "");
  const [bio, setBio] = useState(player.bio ?? "");
  const [vlrId, setVlrId] = useState(player.vlrId ? String(player.vlrId) : "");
  const [valId, setValId] = useState(player.valId ?? "");
  const [esportsPuuids, setEsportsPuuids] = useState(player.esportsPuuids);
  const [liquipediaLink, setLiquipediaLink] = useState(player.liquipediaLink ?? "");
  const [isActive, setIsActive] = useState(player.isActive);
  const [socials, setSocials] = useState<Record<string, string>>(player.socials);

  function handleSave() {
    setErrors({});
    startTransition(async () => {
      const result = await updatePlayerProfile(game, player.id, {
        handle,
        aliases,
        firstName,
        lastName,
        countryCode,
        secondaryCountryCode,
        pronouns,
        birthDate,
        bio,
        vlrId,
        valId,
        esportsPuuids,
        loadedEsportsPuuids: player.esportsPuuids,
        liquipediaLink,
        isActive,
        socials,
      });
      if (!result.ok) {
        setErrors(result.fieldErrors);
        setErrorValues(result.errorValues);
        toast.error(t("saveError"));
        return;
      }
      toast.success(t("saveSuccess"));
    });
  }

  const err = (field: keyof PlayerProfileFieldErrors) =>
    errors[field] ? t(`error.${errors[field]}` as "error.required", field === "esportsPuuids" ? errorValues : undefined) : undefined;

  const pronounOptions = [
    { value: "none", label: t("fieldPronounsNone") },
    { value: PRONOUN_VALUES[0], label: t("pronounFeminine") },
    { value: PRONOUN_VALUES[1], label: t("pronounMasculine") },
    { value: PRONOUN_VALUES[2], label: t("pronounNeutral") },
    { value: PRONOUN_VALUES[3], label: t("pronounFeminineNeutral") },
    { value: PRONOUN_VALUES[4], label: t("pronounMasculineNeutral") },
  ];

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
          <AdminSectionCard title={t("sectionProfile")} description={t("sharedHint")} contentClassName="flex flex-col gap-4">
            <AdminField label={t("fieldHandle")} htmlFor="player-handle" required error={err("handle")}>
              <Input id="player-handle" value={handle} onChange={(e) => setHandle(e.target.value)} aria-invalid={!!errors.handle} />
            </AdminField>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <AdminField label={t("fieldFirstName")} htmlFor="player-first-name">
                <Input id="player-first-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
              </AdminField>
              <AdminField label={t("fieldLastName")} htmlFor="player-last-name">
                <Input id="player-last-name" value={lastName} onChange={(e) => setLastName(e.target.value)} />
              </AdminField>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <AdminField label={t("fieldCountry")} htmlFor="player-country" error={err("countryCode")}>
                <CountrySelect
                  id="player-country"
                  value={countryCode}
                  onChange={setCountryCode}
                  placeholder={t("fieldCountryPlaceholder")}
                  clearLabel={t("fieldCountryClear")}
                  invalid={!!errors.countryCode}
                />
              </AdminField>
              <AdminField label={t("fieldSecondaryCountry")} htmlFor="player-secondary-country" error={err("secondaryCountryCode")}>
                <CountrySelect
                  id="player-secondary-country"
                  value={secondaryCountryCode}
                  onChange={setSecondaryCountryCode}
                  placeholder={t("fieldCountryPlaceholder")}
                  clearLabel={t("fieldCountryClear")}
                  invalid={!!errors.secondaryCountryCode}
                />
              </AdminField>
            </div>

            <AdminField label={t("fieldPronouns")} htmlFor="player-pronouns" error={err("pronouns")}>
              <AdminSelectField
                id="player-pronouns"
                searchable={false}
                invalid={!!errors.pronouns}
                value={pronouns || "none"}
                options={pronounOptions}
                onValueChange={(next) => setPronouns(next && next !== "none" ? next : "")}
              />
            </AdminField>

            <AdminField label={t("fieldBirthDate")} htmlFor="player-birth-date" error={err("birthDate")}>
              <DateInput id="player-birth-date" value={birthDate} onChange={setBirthDate} min={MIN_BIRTH_DATE} aria-invalid={!!errors.birthDate} />
            </AdminField>

            <AdminField label={t("fieldBio")} htmlFor="player-bio" error={err("bio")}>
              <Textarea id="player-bio" value={bio} onChange={(e) => setBio(e.target.value)} rows={4} maxLength={2000} aria-invalid={!!errors.bio} />
            </AdminField>
          </AdminSectionCard>

          <AdminSectionCard title={t("sectionAliases")} description={t("aliasesHint")}>
            <TagsInput
              value={aliases}
              onChange={setAliases}
              placeholder={t("aliasesPlaceholder")}
              addLabel={t("aliasesAdd")}
              emptyLabel={t("aliasesEmpty")}
              removeLabel={t("aliasesRemove")}
            />
          </AdminSectionCard>
        </div>

        <div className="flex flex-col gap-6">
          <AdminSectionCard
            title={
              <span className="flex items-center gap-2">
                <GameMark game={game} />
                {t("sectionGameData", { game: GAME_INFO[game].name })}
              </span>
            }
            description={t("gameDataHint")}
            contentClassName="flex flex-col gap-4"
          >
            {(gameHasVlr(game) || game === "valorant") && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {gameHasVlr(game) && (
                  <AdminField label={t("fieldVlrId")} htmlFor="player-vlr-id" error={err("vlrId")}>
                    <Input id="player-vlr-id" inputMode="numeric" value={vlrId} onChange={(e) => setVlrId(e.target.value)} aria-invalid={!!errors.vlrId} />
                  </AdminField>
                )}
                {game === "valorant" && (
                  <AdminField label={t("fieldValId")} htmlFor="player-val-id" error={err("valId")}>
                    <Input id="player-val-id" value={valId} onChange={(e) => setValId(e.target.value)} aria-invalid={!!errors.valId} />
                  </AdminField>
                )}
              </div>
            )}

            {game === "valorant" && (
              <AdminField label={t("fieldEsportsPuuids")} htmlFor="player-esports-puuids" hint={t("esportsPuuidsHint")} error={err("esportsPuuids")}>
                <TagsInput
                  value={esportsPuuids}
                  onChange={setEsportsPuuids}
                  placeholder={t("esportsPuuidsPlaceholder")}
                  addLabel={t("esportsPuuidsAdd")}
                  emptyLabel={t("esportsPuuidsEmpty")}
                  removeLabel={t("esportsPuuidsRemove")}
                  invalid={!!errors.esportsPuuids}
                />
              </AdminField>
            )}

            <AdminField label={t("fieldLiquipedia")} htmlFor="player-liquipedia" error={err("liquipediaLink")}>
              <Input id="player-liquipedia" value={liquipediaLink} onChange={(e) => setLiquipediaLink(e.target.value)} aria-invalid={!!errors.liquipediaLink} />
            </AdminField>

            <label className="flex w-fit cursor-pointer items-center gap-3 text-sm font-medium">
              <Switch checked={isActive} onCheckedChange={setIsActive} />
              {t("fieldActive")}
            </label>
          </AdminSectionCard>

          {rightExtra}

          <AdminSectionCard title={t("sectionSocials")} contentClassName="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {PERSON_SOCIAL_KEYS.map((key) => (
              <AdminField
                key={key}
                label={key === "discord" ? t("fieldDiscordId") : key.charAt(0).toUpperCase() + key.slice(1)}
                htmlFor={`player-social-${key}`}
                hint={key === "discord" ? t("discordIdHint") : undefined}
                error={errors.socials?.[key] ? t(`error.${errors.socials[key]}`) : undefined}
              >
                <Input
                  id={`player-social-${key}`}
                  value={socials[key] ?? ""}
                  onChange={(e) => setSocials((prev) => ({ ...prev, [key]: e.target.value }))}
                  aria-invalid={!!errors.socials?.[key]}
                />
              </AdminField>
            ))}
          </AdminSectionCard>
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={isPending}>
          {isPending && <Spinner />}
          {t("save")}
        </Button>
      </div>
    </form>
  );
}
