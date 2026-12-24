/**
 * GC-Stats - birthday-celebration
 *
 * On a player's birthday (in the viewer's time zone): a party hat on their photo, and when the
 * profile loads, confetti cannons and a wish at the bottom of the screen. Nothing blocks
 * the page, clicking the hat plays it again (also for visitors who asked for reduced motion).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { isBirthday, todayIn } from "@/lib/birthday";
import { useSiteSettings } from "@/lib/site-settings";

const DURATION_MS = 4_500;
const COLORS = ["#e4ae22", "#f472b6", "#60a5fa", "#34d399", "#f87171", "#c084fc"];

// Spread from the index rather than random, so every play looks as designed.
const CONFETTI = Array.from({ length: 120 }, (_, i) => {
  const fromLeft = i % 2 === 0;
  return {
    fromLeft,
    x: (fromLeft ? 1 : -1) * (8 + ((i * 37) % 60)),
    y: -(35 + ((i * 53) % 60)),
    delay: ((i * 7) % 20) / 25,
    width: 6 + (i % 4) * 2,
    color: COLORS[i % COLORS.length]!,
  };
});

export function BirthdayCelebration({ birthDate }: { birthDate: string }) {
  const t = useTranslations("playerPage");
  const { timezone, loaded } = useSiteSettings();
  const [run, setRun] = useState(0);
  const [playing, setPlaying] = useState(true);
  const isToday = loaded && isBirthday(birthDate, todayIn(timezone));

  useEffect(() => {
    if (!isToday || !playing) return;
    const timer = setTimeout(() => setPlaying(false), DURATION_MS);
    return () => clearTimeout(timer);
  }, [isToday, playing, run]);

  if (!isToday) return null;

  return (
    <>
      <button
        type="button"
        aria-label={t("happyBirthday")}
        title={t("happyBirthday")}
        onClick={() => {
          setRun((value) => value + 1);
          setPlaying(true);
        }}
        className="gcs-bday-hat absolute -top-8 -right-5 z-10 cursor-pointer"
      >
        <svg width="58" height="58" viewBox="0 0 64 64" aria-hidden>
          <path d="M32 8 52 54Q32 64 12 54Z" fill="#f472b6" />
          <path d="M26 22 41 29 45 38 22 31ZM18 40 49 49 52 54Q45 58 37 58L15 48Z" fill="#60a5fa" />
          <path d="M12 54Q32 64 52 54" fill="none" stroke="#e4ae22" strokeWidth="5" strokeLinecap="round" />
          <circle cx="32" cy="9" r="7" fill="#e4ae22" />
        </svg>
      </button>

      {playing &&
        createPortal(
          <div
            key={run}
            aria-hidden
            // Reduced motion only stops the show that starts by itself, a click on the hat asks for it.
            className={`pointer-events-none fixed inset-0 z-[100] overflow-hidden ${run === 0 ? "motion-reduce:hidden" : ""}`}
          >
            {CONFETTI.map((c, i) => (
              <span
                key={i}
                className="gcs-bday-confetti"
                style={
                  {
                    [c.fromLeft ? "left" : "right"]: 0,
                    width: c.width,
                    height: c.width * 1.7,
                    background: c.color,
                    animationDelay: `${c.delay}s`,
                    "--x": `${c.x}vw`,
                    "--y": `${c.y}vh`,
                  } as React.CSSProperties
                }
              />
            ))}
            {/* Deliberately tacky, the good old office WordArt: sunset gradient, stretched, with a slanted cast shadow. */}
            <p className="gcs-bday-wish">
              <span className="gcs-bday-wordart" data-text={t("happyBirthday")}>
                {t("happyBirthday")}
              </span>
            </p>
          </div>,
          document.body,
        )}
    </>
  );
}
