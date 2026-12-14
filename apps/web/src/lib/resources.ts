/**
 * GC-Stats - resources
 *
 * Types, limits and localisation of the public resources page. No DB import,
 * safe in client components.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { ResourceTranslations } from "@gc-stats/db";

export const RESOURCE_TITLE_MAX = 100;
export const RESOURCE_DESCRIPTION_MAX = 500;
export const RESOURCE_URL_MAX = 500;

/** Names DeepL must never translate, any other one is written between braces: `{Challengers}`. */
export const RESOURCE_KEPT_TERMS = ["Game Changers", "VALORANT", "League of Legends", "Riot Games", "GC Stats", "Discord"] as const;

const BRACED_RE = /\{([^{}]+)\}/g;

/** Text as displayed, without the "do not translate" braces. */
export function stripKeepMarks(text: string): string {
  return text.replace(BRACED_RE, "$1");
}

export function hasUnbalancedBraces(text: string): boolean {
  return /[{}]/.test(stripKeepMarks(text));
}

// Predefined icons a link can use instead of an image, components in components/site/resource-image.tsx.
export const RESOURCE_SOCIAL_ICONS = ["discord", "x", "twitch", "youtube", "instagram", "tiktok", "kick", "bilibili", "weibo"] as const;
export const RESOURCE_STANDARD_ICONS = [
  "website",
  "link",
  "book",
  "file",
  "form",
  "calendar",
  "trophy",
  "users",
  "shield",
  "gamepad",
  "video",
  "megaphone",
  "chat",
  "mail",
  "info",
  "help",
] as const;

export type ResourceIconKey = (typeof RESOURCE_SOCIAL_ICONS)[number] | (typeof RESOURCE_STANDARD_ICONS)[number];

export function isResourceIcon(value: string): value is ResourceIconKey {
  return ([...RESOURCE_SOCIAL_ICONS, ...RESOURCE_STANDARD_ICONS] as string[]).includes(value);
}

export type ResourceText = {
  titleEn: string;
  descriptionEn?: string | null;
  translations: ResourceTranslations;
};

export type ResourceLinkRow = {
  id: number;
  categoryId: number;
  titleEn: string;
  descriptionEn: string | null;
  translations: ResourceTranslations;
  url: string;
  imageUrl: string | null;
  icon: string | null;
  order: number;
};

export type ResourceCategoryRow = {
  id: number;
  titleEn: string;
  translations: ResourceTranslations;
  order: number;
  links: ResourceLinkRow[];
};

/** The machine translation of the locale, else the English source. */
export function localizeResource(entry: ResourceText, locale: string): { title: string; description: string } {
  const auto = locale === "en" ? undefined : entry.translations[locale];
  return {
    title: auto?.title || stripKeepMarks(entry.titleEn),
    description: auto?.description || stripKeepMarks(entry.descriptionEn ?? ""),
  };
}
