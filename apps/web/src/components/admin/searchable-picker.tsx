/**
 * GC-Stats - searchable-picker
 *
 * Searchable dropdown over options that are already loaded, so the filter runs in the browser (the same portaled
 * pattern as OrganizationPicker, without the server search). Arrow keys move through the options, Enter picks one,
 * and Escape or Tab closes the list. The list opens upwards when there is no room for it below the select.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia License v1.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { ChevronDownIcon } from "lucide-react";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { cn } from "@/lib/utils";
import { matchesSearchWords, searchWords } from "@/lib/search-words";
import { useAnchorRect } from "@/hooks/use-anchor-rect";

/** Height of the open list with its search box, in pixels: the most it can take. */
const LIST_HEIGHT = 320;

export interface SearchablePickerOption {
  id: string;
  label: string;
  disabled?: boolean;
}

export function SearchablePicker({
  id,
  value,
  options,
  onChange,
  placeholder,
  noneLabel,
  searchPlaceholder,
  noResultsLabel,
  invalid,
  disabled,
  className,
  ariaLabel,
}: {
  id?: string;
  /** The chosen option's id, or null for none. */
  value: string | null;
  options: SearchablePickerOption[];
  onChange: (id: string | null) => void;
  placeholder: string;
  noneLabel: string;
  searchPlaceholder: string;
  noResultsLabel: string;
  invalid?: boolean;
  disabled?: boolean;
  /** Extra classes of the closed select. */
  className?: string;
  /** Accessible name of a select that has no label of its own. */
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [mounted, setMounted] = useState(false);
  const listId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const rect = useAnchorRect(open, triggerRef);

  const roomBelow = rect ? window.innerHeight - rect.bottom : 0;
  const opensUp = rect !== null && roomBelow < LIST_HEIGHT && rect.top > roomBelow;

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    function onClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target)) return;
      if (contentRef.current?.contains(target)) return;
      setOpen(false);
    }
    // Capture phase, since a canvas can stop the propagation of its mousedown events.
    document.addEventListener("mousedown", onClickOutside, true);
    return () => document.removeEventListener("mousedown", onClickOutside, true);
  }, []);

  // Keeps the highlighted row in view while the arrow keys move it.
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const label = options.find((o) => o.id === value)?.label ?? null;
  const words = searchWords(query);
  const matches = words.length ? options.filter((o) => matchesSearchWords(o.label, words)) : options;
  const rows: { id: string | null; label: string; disabled?: boolean }[] = [{ id: null, label: noneLabel }, ...matches];

  // Closing gives the focus back to the select. Otherwise the search box unmounts with the focus, and Tab starts again at the top of the page.
  function closeToTrigger() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function choose(next: string | null) {
    onChange(next);
    setQuery("");
    closeToTrigger();
  }

  // Where the highlight starts for a search: on the first champion that matches and can be chosen, so Enter picks it.
  // The none row only when nothing can be picked, so Enter never clears a champion while searching by accident.
  function startingRow(search: string): number {
    const words = searchWords(search);
    if (!words.length) return 0;
    const firstEnabled = options.filter((o) => matchesSearchWords(o.label, words)).findIndex((o) => !o.disabled);
    return firstEnabled === -1 ? 0 : firstEnabled + 1;
  }

  // The row the arrow keys land on: the next one that can be chosen, or the current one when there is none.
  function nextEnabled(from: number, delta: 1 | -1): number {
    for (let i = from + delta; i >= 0 && i < rows.length; i += delta) {
      if (!rows[i]!.disabled) return i;
    }
    return from;
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setActive(nextEnabled(active, event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const row = rows[active];
      if (row && !row.disabled) choose(row.id);
    } else if (event.key === "Escape") {
      closeToTrigger();
    } else if (event.key === "Tab") {
      // The list is portaled to the end of the page, so Tab from its search box would skip the draft. Give the focus back
      // to the select without preventing the default, so the browser moves on from there to the next select.
      closeToTrigger();
    }
  }

  return (
    <>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        aria-invalid={invalid}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => {
          setActive(0);
          setOpen((o) => !o);
        }}
        onKeyDown={(event) => {
          // A typed letter or digit opens the list with it as the search. Space is left to the button, which opens the list too.
          if (event.key.length !== 1 || event.key === " " || event.ctrlKey || event.metaKey || event.altKey) return;
          event.preventDefault();
          setQuery(event.key);
          setActive(startingRow(event.key));
          setOpen(true);
        }}
        className={cn(
          "flex h-8 w-full min-w-0 items-center justify-between gap-1.5 rounded-lg border border-input bg-card px-2.5 shadow-xs py-1 text-left text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
          className,
        )}
      >
        <span className={cn("truncate", !label && "text-muted-foreground")}>{label ?? placeholder}</span>
        <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
      </button>

      {open &&
        mounted &&
        rect &&
        createPortal(
          <div
            ref={contentRef}
            style={{
              position: "fixed",
              ...(opensUp ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
              left: rect.left,
              width: Math.max(rect.width, 288),
            }}
            className="z-50 overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-soft-lg"
          >
            <div className="p-1.5">
              <Input
                autoFocus
                role="combobox"
                aria-expanded="true"
                aria-controls={listId}
                aria-activedescendant={`${listId}-${active}`}
                placeholder={searchPlaceholder}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(startingRow(e.target.value));
                }}
                onKeyDown={onKeyDown}
              />
            </div>
            <div ref={listRef} id={listId} role="listbox" className="max-h-64 overflow-y-auto p-1">
              {rows.map((row, index) => (
                <button
                  key={row.id ?? "none"}
                  id={`${listId}-${index}`}
                  type="button"
                  role="option"
                  aria-selected={active === index}
                  disabled={row.disabled}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(row.id)}
                  className={cn(
                    "flex w-full items-center rounded-md px-2 py-1.5 text-left text-sm active:brightness-95 disabled:pointer-events-none disabled:opacity-50",
                    active === index ? "bg-accent text-accent-foreground" : value === row.id && "bg-accent/60",
                  )}
                >
                  <span className="truncate">{row.label}</span>
                </button>
              ))}
              {matches.length === 0 && <p className="px-2 py-1.5 text-sm text-muted-foreground">{noResultsLabel}</p>}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
