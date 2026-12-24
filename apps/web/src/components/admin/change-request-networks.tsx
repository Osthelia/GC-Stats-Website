/**
 * GC-Stats - change-request-networks
 *
 * Footer of the change request header: account link state, networks of the
 * requester's account and networks of the edited profile, matches highlighted.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { useTranslations } from "next-intl";
import { CheckIcon, GlobeIcon, LinkIcon, UnlinkIcon } from "lucide-react";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { cn } from "@/lib/utils";
import { DiscordIcon, InstagramIcon, TiktokIcon, TwitchIcon, XIcon, YoutubeIcon } from "@/components/icons/brand-icons";
import { compareNetworks, type HeaderNetwork, type NetworkKey } from "@/lib/change-request-networks";
import type { AdminChangeRequestDetail } from "@/lib/admin-change-requests";

const ICONS: Record<NetworkKey, React.ComponentType<{ className?: string }>> = {
  discord: DiscordIcon,
  twitch: TwitchIcon,
  twitter: XIcon,
  instagram: InstagramIcon,
  youtube: YoutubeIcon,
  tiktok: TiktokIcon,
};

const NAMES: Record<NetworkKey, string> = {
  discord: "Discord",
  twitch: "Twitch",
  twitter: "X",
  instagram: "Instagram",
  youtube: "YouTube",
  tiktok: "TikTok",
};

function NetworkChip({ network, matched, matchLabel }: { network: HeaderNetwork; matched: boolean; matchLabel: string }) {
  const Icon = ICONS[network.key] ?? GlobeIcon;
  const content = (
    <>
      <Icon className="size-3.5 shrink-0" />
      <span className="text-muted-foreground">{NAMES[network.key]}</span>
      <span className="max-w-48 truncate font-medium">{network.label}</span>
      {matched && (
        <span className="inline-flex items-center gap-0.5 text-emerald-500">
          <CheckIcon className="size-3.5" aria-hidden="true" />
          {matchLabel}
        </span>
      )}
    </>
  );
  const className = cn(
    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs",
    matched ? "border-emerald-500/40 bg-emerald-500/10" : "border-border/60 bg-muted/30",
  );
  return network.href ? (
    <a href={network.href} target="_blank" rel="noopener noreferrer" className={cn(className, "transition-colors hover:bg-accent active:translate-y-px")}>
      {content}
    </a>
  ) : (
    <span className={className}>{content}</span>
  );
}

export function ChangeRequestNetworks({ detail }: { detail: AdminChangeRequestDetail }) {
  const t = useTranslations("admin.changeRequests.detail.networks");
  const { account, profile } = compareNetworks(detail.requesterNetworks, detail.subjectSocials);
  const isPerson = detail.subjectType === "person";
  const link = detail.subjectLink;

  return (
    <div className="flex flex-col gap-3">
      {detail.requesterUserId && isPerson && (
        <div className="flex flex-wrap items-center gap-2">
          {link.state === "requester" && (
            <Badge variant="success">
              <LinkIcon />
              {t("linked")}
            </Badge>
          )}
          {link.state === "other" && (
            <Badge variant="warning">
              <LinkIcon />
              {t("linkedOther", { username: link.username ?? "?" })}
            </Badge>
          )}
          {link.state === "none" && (
            <Badge variant="secondary">
              <UnlinkIcon />
              {t("notLinked")}
            </Badge>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {detail.requesterUserId && (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">{t("account")}</span>
            <div className="flex flex-wrap gap-1.5">
              {account.length === 0 ? (
                <span className="text-xs text-muted-foreground">{t("noAccountNetworks")}</span>
              ) : (
                account.map((network) => <NetworkChip key={network.key} network={network} matched={network.matched} matchLabel={t("match")} />)
              )}
            </div>
          </div>
        )}
        {isPerson && (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">{t("profile")}</span>
            <div className="flex flex-wrap gap-1.5">
              {profile.length === 0 ? (
                <span className="text-xs text-muted-foreground">{t("noProfileNetworks")}</span>
              ) : (
                profile.map((network) => <NetworkChip key={network.key} network={network} matched={network.matched} matchLabel={t("match")} />)
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
