/**
 * GC-Stats - step-nav
 *
 * Vertical "steps" navigation for long documentation pages: one dot per section
 * on a rail, smaller dots for sub sections, following the scroll position.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export type Step = { id: string; title: string; children?: Omit<Step, "children">[] };

/** Distance from the top of the viewport under which a section counts as reached (sticky header + scroll margin). */
const REACHED_OFFSET = 120;

export function StepNav({ steps, label }: { steps: Step[]; label: string }) {
  const ids = steps.flatMap((step) => [step.id, ...(step.children ?? []).map((child) => child.id)]);
  const idList = ids.join(" ");
  const [active, setActive] = useState<string>(ids[0] ?? "");

  useEffect(() => {
    const sectionIds = idList.split(" ");
    let frame = 0;

    function update() {
      frame = 0;
      // The last sections may be too short to ever reach the top of the screen.
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const reached = sectionIds.filter((id) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= REACHED_OFFSET);
      if (!atBottom) {
        setActive(reached[reached.length - 1] ?? sectionIds[0] ?? "");
        return;
      }
      // Several sections share the last screen: keep the one the reader asked for, if it is on it.
      const asked = sectionIds.find((id) => `#${id}` === window.location.hash);
      const rect = asked ? document.getElementById(asked)?.getBoundingClientRect() : undefined;
      const visible = !!rect && rect.bottom > 0 && rect.top < window.innerHeight;
      setActive((visible ? asked : sectionIds[sectionIds.length - 1]) ?? "");
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }

    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    // Already at the bottom, a click on another section changes the hash without scrolling.
    window.addEventListener("hashchange", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("hashchange", schedule);
    };
  }, [idList]);

  const activeIndex = ids.indexOf(active);

  function item(step: Omit<Step, "children">, sub: boolean) {
    const index = ids.indexOf(step.id);
    const current = index === activeIndex;
    const passed = index < activeIndex;

    return (
      <a
        href={`#${step.id}`}
        aria-current={current ? "step" : undefined}
        className={cn(
          "group relative flex items-center gap-3 rounded-lg pe-2 transition-all hover:bg-[var(--gcs-hover)] active:scale-[0.97]",
          sub ? "py-1 text-xs" : "py-2 text-sm font-semibold",
          current ? "text-neutral-50" : "text-neutral-500 hover:text-neutral-200",
        )}
      >
        <span className="flex w-5 flex-none justify-center">
          <span
            className={cn(
              "relative rounded-full border-2 transition-all",
              sub ? "size-2" : "size-3.5",
              current || passed ? "border-[#e4ae22]" : "border-neutral-700 group-hover:border-neutral-500",
              passed ? "bg-[#e4ae22]" : "bg-[var(--gcs-bg)]",
              current && "bg-[#e4ae22] ring-4 ring-[#e4ae22]/20",
            )}
          />
        </span>
        {step.title}
      </a>
    );
  }

  return (
    <nav aria-label={label}>
      <ol className="relative">
        {/* Rail behind the dots, centered on the dot column. */}
        <span aria-hidden className="absolute top-4 bottom-4 start-[9px] w-0.5 bg-neutral-800" />
        {steps.map((step) => (
          <li key={step.id}>
            {item(step, false)}
            {step.children && (
              <ol>
                {step.children.map((child) => (
                  <li key={child.id}>{item(child, true)}</li>
                ))}
              </ol>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
