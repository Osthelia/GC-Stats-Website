/**
 * GC-Stats - dashboard-guide
 *
 * The basic tour of the dashboard. A step whose target is not on screen
 * (no permission, no organization, small screen) is skipped by GuideTour.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { GuideTour } from "@osthelia/dashboard-ui/components/guide-tour";

/** Raise it to offer the tour again after a real change. */
const GUIDE_VERSION = 1;

export function DashboardGuide({ offer }: { offer: boolean }) {
  const t = useTranslations("dashboard.guide");
  const step = (key: "welcome" | "organization" | "game" | "people" | "content" | "broadcast" | "help", target?: string) => ({
    target,
    title: t(`${key}.title`),
    description: t(`${key}.description`),
  });

  return (
    <GuideTour
      id="gcs-dashboard"
      version={GUIDE_VERSION}
      offer={offer}
      steps={[
        step("welcome"),
        step("organization", "org-switcher"),
        step("game", "game-switcher"),
        step("people", "nav-organization"),
        step("content", "nav-content"),
        step("broadcast", "nav-broadcast"),
        step("help", "guide-button"),
      ]}
    />
  );
}
