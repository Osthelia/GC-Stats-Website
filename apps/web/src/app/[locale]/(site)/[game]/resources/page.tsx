/**
 * GC-Stats - resources page
 *
 * Public list of a game's useful links, grouped by category, managed from /admin/{game}/resources.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getLocale, getTranslations } from "next-intl/server";
import { ExternalLink } from "lucide-react";
import { GAME_INFO } from "@gc-stats/db/game";
import { ResourceImage } from "@/components/site/resource-image";
import { listResourceCategories } from "@/lib/resources-data";
import { localizeResource } from "@/lib/resources";
import { staticTitleMetadata } from "@/lib/page-metadata";
import { gameFromParams } from "@/lib/game";

export const generateMetadata = staticTitleMetadata("resourcesPage.title");

export const dynamic = "force-dynamic";

export default async function ResourcesPage({ params }: { params: Promise<{ game: string }> }) {
  const game = await gameFromParams(params);
  const [t, locale, categories] = await Promise.all([getTranslations("resourcesPage"), getLocale(), listResourceCategories(game)]);
  const filled = categories.filter((category) => category.links.length > 0);

  return (
    <div className="mx-auto max-w-[clamp(1500px,88vw,2400px)] space-y-12 px-6 py-9 pb-[72px]">
      <div className="border-b border-neutral-800 pb-6 text-center">
        <h1 className="text-3xl font-black tracking-tight text-neutral-50 uppercase sm:text-4xl">{t("title")}</h1>
        <p className="mt-2 text-sm text-neutral-500">{t("subtitle", { game: GAME_INFO[game].name })}</p>
      </div>

      {filled.length === 0 && <p className="text-center text-sm text-neutral-500">{t("empty")}</p>}

      <div className="grid grid-cols-1 items-start gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
        {filled.map((category) => (
          <section key={category.id} className="space-y-4">
            <div className="border-b border-neutral-800 pb-2">
              <h2 className="text-xs font-bold tracking-[0.2em] text-neutral-200 uppercase">{localizeResource(category, locale).title}</h2>
            </div>
            <div className="flex flex-col gap-4">
              {category.links.map((link) => {
                const { title, description } = localizeResource(link, locale);
                return (
                  <a
                    key={link.id}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center gap-4 rounded-sm border border-neutral-900 bg-[#050505] p-4 transition-all hover:border-[#e4ae22] hover:bg-[var(--gcs-surface)] active:scale-[0.99]"
                  >
                    <ResourceImage src={link.imageUrl} icon={link.icon} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold break-words text-neutral-50">{title}</span>
                      {description && <span className="mt-1 block text-xs leading-relaxed whitespace-pre-line text-neutral-400">{description}</span>}
                    </span>
                    <ExternalLink className="size-4 shrink-0 text-neutral-600 group-hover:text-[#e4ae22]" aria-hidden="true" />
                  </a>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
