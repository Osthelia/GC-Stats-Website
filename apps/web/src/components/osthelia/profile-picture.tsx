/**
 * GC-Stats - profile-picture
 *
 * The picture of the Osthelia account: saved at Osthelia ID as soon as it is cropped.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useOstheliaClient } from "@osthelia/auth/react";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { refreshProfileCopy } from "@/actions/osthelia-profile";
import { useImagePicker } from "@/components/forms/use-image-picker";
import { SettingsCard } from "@/components/settings/settings-card";
import { UserAvatar } from "@/components/user/user-avatar";
import { useRouter } from "@/i18n/navigation";
import { IMAGE_PRESETS } from "@/lib/image-upload";
import { removePicture, uploadPicture, type PictureError } from "@/lib/profile-picture";
import { formatLabel } from "@osthelia/dashboard-ui/lib/image";
import { dangerButtonClass, fieldErrorClass, secondaryButtonClass } from "./styles";

export function ProfilePicture({ name, src }: { name: string; src: string | null }) {
  const client = useOstheliaClient();
  // The picture saved here, newer than the profile the page loaded.
  const [saved, setSaved] = useState<{ picture: string | null }>();
  const picture = saved ? saved.picture : src;
  const t = useTranslations("accountSettings.profile");
  const tUpload = useTranslations("imageUpload");
  const router = useRouter();
  const [error, setError] = useState<PictureError | null>(null);
  const [pending, startTransition] = useTransition();

  function save(action: () => Promise<PictureError | null>) {
    setError(null);
    startTransition(async () => {
      try {
        const failed = await action();
        if (failed) return setError(failed);
      } catch {
        return setError("failed");
      }
      // Saved by now: a failure to reload is not a failure to save.
      try {
        const { data } = await client.account.profile();
        if (data) setSaved({ picture: data.picture });
      } catch (error) {
        console.error("[profile] picture not reloaded", error);
      }
      try {
        await refreshProfileCopy();
      } catch (error) {
        console.error("[profile] copy not refreshed", error);
      }
      router.refresh();
    });
  }

  const picker = useImagePicker({ preset: "avatar", note: t("picture.moderationNote"), onPick: (file) => save(() => uploadPicture(file)) });
  const busy = pending || picker.checking;
  const { accept, maxMb, minSide } = IMAGE_PRESETS.avatar;
  const message = picker.error
    ? tUpload(`error.${picker.error}`, { max: maxMb, min: minSide, formats: accept.map(formatLabel).join(", ") })
    : error && t(`picture.error.${error}`);

  return (
    <SettingsCard heading={t("pictureLabel")}>
      <div className="flex flex-wrap items-center gap-4">
        <div className="h-[88px] w-[88px] flex-none overflow-hidden rounded-full border border-neutral-800 bg-[var(--gcs-surface-2)]">
          {/* Keyed, so a new picture forgets a previous load failure. */}
          <UserAvatar key={picture} image={picture} initial={name.charAt(0).toUpperCase()} className="h-full w-full object-cover" />
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={picker.openFilePicker}
          className={`${secondaryButtonClass} inline-flex items-center gap-2 active:scale-[0.97]`}
        >
          {busy && <Loader2 className="size-4 animate-spin" />}
          {busy ? t("picture.sending") : t("picture.change")}
        </button>
        {picture && (
          <button type="button" disabled={busy} onClick={() => save(removePicture)} className={`${dangerButtonClass} active:scale-[0.97]`}>
            {t("picture.remove")}
          </button>
        )}
      </div>
      {message && (
        <p role="alert" className={`mt-3 ${fieldErrorClass}`}>
          {message}
        </p>
      )}
      {picker.element}
    </SettingsCard>
  );
}
