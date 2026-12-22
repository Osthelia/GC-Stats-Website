/**
 * GC-Stats - passkey-reset-notice
 *
 * The one-time notice for people whose passkeys were reset in the move to Osthelia ID.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { usePasskeyResetNotice } from "@osthelia/auth/react";
import { useTranslations } from "next-intl";
import { PasskeyIcon } from "@/components/icons/brand-icons";
import { OstheliaAuth, useErrorText } from "./osthelia-auth";
import { primaryButtonClass } from "./styles";

/** `applies` says whether this person had a passkey before the move; `onDismiss` remembers "not now", `onAdded` a new passkey. */
export function PasskeyResetNotice({ applies, onDismiss, onAdded }: { applies: boolean; onDismiss: () => void; onAdded: () => void }) {
  return (
    <OstheliaAuth>
      <Notice applies={applies} onDismiss={onDismiss} onAdded={onAdded} />
    </OstheliaAuth>
  );
}

function Notice({ applies, onDismiss, onAdded }: { applies: boolean; onDismiss: () => void; onAdded: () => void }) {
  const t = useTranslations("auth.passkeyNotice");
  const errorText = useErrorText();
  const notice = usePasskeyResetNotice({ applies });
  if (!notice.visible) return null;
  const error = errorText(notice.error);

  return (
    <section aria-labelledby="passkey-notice-title" className="mb-8 flex items-start gap-3.5 rounded-[14px] border border-[#e4ae22]/30 bg-[#e4ae22]/8 p-5">
      <span className="flex h-8 w-8 flex-none items-center justify-center rounded-[8px] bg-[#e4ae22]/12 text-[#e4ae22]">
        <PasskeyIcon className="h-[17px] w-[17px]" />
      </span>
      <div className="flex-1">
        <h2 id="passkey-notice-title" className="text-[15px] font-semibold text-neutral-50">
          {t("title")}
        </h2>
        <p className="mt-1 text-[13.5px] leading-[1.6] text-neutral-400">{t("body")}</p>
        {error && (
          <p role="alert" className="mt-2 text-[13px] text-[#e08585]">
            {error}
          </p>
        )}
        <div className="mt-4 flex items-center gap-3">
          <button
            type="button"
            onClick={() => void notice.addPasskey().then((result) => !result.error && onAdded())}
            disabled={notice.pending}
            className={primaryButtonClass}
          >
            {t("add")}
          </button>
          <button
            type="button"
            onClick={() => {
              onDismiss();
              notice.dismiss();
            }}
            className="text-[13.5px] font-medium text-neutral-400 transition-colors hover:text-neutral-100"
          >
            {t("notNow")}
          </button>
        </div>
      </div>
    </section>
  );
}
