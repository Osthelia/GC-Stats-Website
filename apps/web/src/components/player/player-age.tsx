/**
 * GC-Stats - player-age
 *
 * Age of a player, the birth date shows on hover, focus or tap. The age follows the calendar of
 * the viewer's time zone, so it is only known in the browser.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ageOn, todayIn } from "@/lib/birthday";
import { useSiteSettings } from "@/lib/site-settings";

export function PlayerAge({ birthDate, birthDateLabel }: { birthDate: string; birthDateLabel: string }) {
  const [open, setOpen] = useState(false);
  const pointerType = useRef("");
  const t = useTranslations("playerPage");
  const { timezone, loaded } = useSiteSettings();
  if (!loaded) return null;

  const label = t("age", { age: ageOn(birthDate, todayIn(timezone)) });

  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger
        closeOnClick={false}
        onPointerDown={(event) => {
          pointerType.current = event.pointerType;
        }}
        // Touch screens have no hover, a tap opens and closes it. A mouse or keyboard click keeps it open.
        onClick={() => {
          const touch = pointerType.current === "touch" || pointerType.current === "pen";
          pointerType.current = "";
          setOpen((value) => (touch ? !value : true));
        }}
        aria-label={`${label}, ${birthDateLabel}`}
        className="cursor-pointer rounded-md text-[13px] font-semibold text-neutral-400 underline decoration-neutral-700 decoration-dotted underline-offset-4 transition-all duration-150 hover:text-neutral-200 active:scale-[0.97]"
      >
        {label}
      </TooltipTrigger>
      <TooltipContent>{birthDateLabel}</TooltipContent>
    </Tooltip>
  );
}
