/**
 * GC-Stats - linked-accounts-section
 *
 * The Discord, Twitch and X accounts linked to the account.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import type { LinkedAccountData, SocialProvider } from "@osthelia/auth/client";
import { useTranslations } from "next-intl";
import { DiscordIcon, TwitchIcon, XIcon } from "@/components/icons/brand-icons";
import { SettingsCard } from "@/components/settings/settings-card";
import { ConfirmButton } from "./confirm-button";
import { useErrorText } from "./osthelia-auth";
import { secondaryButtonClass } from "./styles";

const PROVIDERS = [
  { id: "discord", label: "Discord", Icon: DiscordIcon, color: "#5865F2" },
  { id: "twitch", label: "Twitch", Icon: TwitchIcon, color: "#9146FF" },
  { id: "twitter", label: "X", Icon: XIcon, color: "#000000" },
] as const;

export function LinkedAccountsSection({
  accounts,
  canUnlink,
  pending,
  error,
  linkedNotice,
  linkErrorNotice,
  link,
  unlink,
}: {
  accounts: LinkedAccountData[];
  canUnlink: boolean;
  pending: boolean;
  error: Parameters<ReturnType<typeof useErrorText>>[0];
  /** The provider the page was opened after linking, from the link's return address. */
  linkedNotice?: string;
  /** The error code the page was opened with after a link that failed. */
  linkErrorNotice?: string;
  link: (provider: SocialProvider) => void;
  unlink: (account: LinkedAccountData) => void;
}) {
  const t = useTranslations("accountSettings.connectedAccounts");
  const errorText = useErrorText();
  const message = errorText(error) ?? (linkErrorNotice ? errorText({ code: linkErrorNotice as never, status: 400 }) : null);
  const linkedLabel = PROVIDERS.find((provider) => provider.id === linkedNotice)?.label;

  return (
    <SettingsCard heading={t("heading")}>
      <div className="flex flex-col gap-2.5">
        {linkedLabel && <p className="text-[13px] text-[#7cc48a]">{t("linkedSuccess", { provider: linkedLabel })}</p>}
        {message && (
          <p role="alert" className="text-[13px] text-[#e08585]">
            {message}
          </p>
        )}

        {PROVIDERS.map(({ id, label, Icon, color }) => {
          const account = accounts.find((candidate) => candidate.providerId === id);
          return (
            <div key={id} className="flex items-center gap-3 rounded-[10px] border border-neutral-800 px-4 py-3">
              <span className="flex h-8 w-8 flex-none items-center justify-center rounded-[8px] text-white" style={{ background: color }}>
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <span className="flex-1 text-[14.5px] font-medium text-neutral-100">{label}</span>
              <span className={`text-[13px] ${account ? "text-[#7cc48a]" : "text-neutral-500"}`}>{account ? t("linked") : t("notLinked")}</span>
              {account && canUnlink && <ConfirmButton label={t("unlink")} disabled={pending} onConfirm={() => unlink(account)} />}
              {!account && (
                <button type="button" onClick={() => link(id)} disabled={pending} className={`${secondaryButtonClass} !px-3 !py-1.5 !text-[13px]`}>
                  {t("connect")}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </SettingsCard>
  );
}
