/**
 * GC-Stats - resource-image
 *
 * Visual of a resource link: its image, else its predefined icon, else a neutral link icon.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import {
  BookOpen,
  Calendar,
  CircleHelp,
  ClipboardList,
  FileText,
  Gamepad2,
  Info,
  Link2,
  Mail,
  Megaphone,
  MessagesSquare,
  Shield,
  Trophy,
  Users,
  Video,
} from "lucide-react";
import {
  BilibiliIcon,
  DiscordIcon,
  InstagramIcon,
  KickIcon,
  TiktokIcon,
  TwitchIcon,
  WebsiteIcon,
  WeiboIcon,
  XIcon,
  YoutubeIcon,
  SOCIAL_BRAND_COLORS,
} from "@/components/icons/brand-icons";
import { isResourceIcon, type ResourceIconKey } from "@/lib/resources";
import { useImageWithRetry } from "@/lib/use-image-with-retry";
import { cn } from "@/lib/utils";

export const RESOURCE_ICON_COMPONENTS: Record<ResourceIconKey, React.ComponentType<{ className?: string }>> = {
  discord: DiscordIcon,
  x: XIcon,
  twitch: TwitchIcon,
  youtube: YoutubeIcon,
  instagram: InstagramIcon,
  tiktok: TiktokIcon,
  kick: KickIcon,
  bilibili: BilibiliIcon,
  weibo: WeiboIcon,
  website: WebsiteIcon,
  link: Link2,
  book: BookOpen,
  file: FileText,
  form: ClipboardList,
  calendar: Calendar,
  trophy: Trophy,
  users: Users,
  shield: Shield,
  gamepad: Gamepad2,
  video: Video,
  megaphone: Megaphone,
  chat: MessagesSquare,
  mail: Mail,
  info: Info,
  help: CircleHelp,
};

function getSafeImageSrc(value: string | null | undefined): string | null {
  if (!value) return null;

  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function ResourceImage({ src, icon, className }: { src: string | null; icon?: string | null; className?: string }) {
  const { imgRef, attemptSrc, failed, handleError } = useImageWithRetry(src);
  const box = cn("size-12 shrink-0 rounded-lg border", className);
  const safeSrc = getSafeImageSrc(attemptSrc ?? src);

  if (!safeSrc || failed) {
    const key = icon && isResourceIcon(icon) ? icon : null;
    const Icon = key ? RESOURCE_ICON_COMPONENTS[key] : Link2;
    return (
      <span className={cn(box, "bg-muted text-muted-foreground flex items-center justify-center")}>
        <span className="flex" style={{ color: key ? SOCIAL_BRAND_COLORS[key] : undefined }} aria-hidden="true">
          <Icon className="size-5" />
        </span>
      </span>
    );
  }

  return <img ref={imgRef} src={safeSrc} alt="" className={cn(box, "object-contain")} onError={handleError} />;
}
