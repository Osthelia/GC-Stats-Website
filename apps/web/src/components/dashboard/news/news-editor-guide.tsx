/**
 * GC-Stats - news-editor-guide
 *
 * Short guided tour of the article editor (creation and edition), limited to
 * what is not obvious. A step whose element is not on the page (new article,
 * no permission) is skipped by GuideTour.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { GuideTour } from "@osthelia/dashboard-ui/components/guide-tour";

type StepKey = "content" | "cover" | "relations" | "status" | "conversation" | "create";

export function NewsEditorGuide({ isNew }: { isNew: boolean }) {
  const t = useTranslations("dashboard.newsEditorGuide");
  const step = (key: StepKey, target: string) => ({ target, title: t(`${key}.title`), description: t(`${key}.description`) });

  return (
    <GuideTour
      id="gcs-news-editor"
      after="gcs-dashboard"
      label={t("button")}
      offerText={t("offer")}
      steps={[
        step("content", "news-content"),
        step("cover", "news-cover"),
        step("relations", "news-relations"),
        step("status", "news-status"),
        step("conversation", "news-conversation"),
        // A new article only has its content: say what appears once it is saved.
        ...(isNew ? [step("create", "news-save")] : []),
      ]}
    />
  );
}
