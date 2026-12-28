/**
 * GC-Stats - scope-fields
 *
 * Checkboxes of the scopes of an API key, shared by /settings/api and the dashboard.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useId } from "react";
import { InfoIcon, LockIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Checkbox } from "@/components/ui/checkbox";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { availableScopes, SCOPE_REQUIRES, type ApiKeyScope } from "@/lib/api-key-scopes";

const MESSAGE_KEYS = {
  "data-explorer:query": "query",
  "data-explorer:ask": "ask",
  "data-explorer:organizations": "organizations",
} as const satisfies Record<ApiKeyScope, string>;

export function ApiKeyScopeFields({
  owner,
  value,
  onChange,
  disabled,
  lockedReason,
}: {
  owner: "user" | "organization";
  value: ApiKeyScope[];
  onChange: (scopes: ApiKeyScope[]) => void;
  disabled?: boolean;
  /** Why no scope can be granted to this key for now. */
  lockedReason?: string;
}) {
  const t = useTranslations("apiKeyScopes");
  const id = useId();

  /** Granting a scope grants the one it needs, removing it removes those that need it. */
  function toggle(scope: ApiKeyScope, checked: boolean) {
    const next = new Set(value);
    if (checked) {
      next.add(scope);
      const required = SCOPE_REQUIRES[scope];
      if (required) next.add(required);
    } else {
      next.delete(scope);
      for (const other of value) if (SCOPE_REQUIRES[other] === scope) next.delete(other);
    }
    onChange(availableScopes(owner).filter((candidate) => next.has(candidate)));
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 flex items-center gap-1.5 text-[13px]">
        {t("label")}
        {lockedReason && (
          <Tooltip>
            <TooltipTrigger
              type="button"
              aria-label={lockedReason}
              className="inline-flex rounded-full text-amber-400 outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring/50 active:opacity-70"
            >
              <LockIcon className="size-3.5" aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent className="max-w-64">{lockedReason}</TooltipContent>
          </Tooltip>
        )}
      </legend>
      {availableScopes(owner).map((scope) => (
        <div key={scope} className="flex items-center gap-2 text-[13.5px]">
          <Checkbox
            id={`${id}-${scope}`}
            checked={value.includes(scope)}
            onCheckedChange={(checked) => toggle(scope, checked)}
            disabled={disabled || !!lockedReason}
          />
          <label htmlFor={`${id}-${scope}`} className="cursor-pointer">
            {t(`${MESSAGE_KEYS[scope]}.name`)}
          </label>
          <Tooltip>
            <TooltipTrigger
              type="button"
              aria-label={t(`${MESSAGE_KEYS[scope]}.description`)}
              className="inline-flex rounded-full text-neutral-500 outline-none transition-colors hover:text-neutral-200 focus-visible:ring-2 focus-visible:ring-ring/50 active:opacity-70"
            >
              <InfoIcon className="size-3.5" aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent className="max-w-64">{t(`${MESSAGE_KEYS[scope]}.description`)}</TooltipContent>
          </Tooltip>
        </div>
      ))}
    </fieldset>
  );
}
