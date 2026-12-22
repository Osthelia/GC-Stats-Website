/**
 * GC-Stats - osthelia-auth
 *
 * Gives the account components their Osthelia ID client, in the language of the page, and the text of its errors.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { createOstheliaClient, type OstheliaError } from "@osthelia/auth/client";
import { OstheliaProvider } from "@osthelia/auth/react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { ostheliaErrorKey } from "@/lib/osthelia-errors";

/** One client for the page. It is created in the browser: requests go to this site's own /o-id. */
export function OstheliaAuth({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const [client] = useState(() => createOstheliaClient({ locale }));
  return <OstheliaProvider client={client}>{children}</OstheliaProvider>;
}

/** The translated text of an Osthelia ID error, null when there is none. */
export function useErrorText() {
  const t = useTranslations();
  return (error: Pick<OstheliaError, "code" | "status"> | null | undefined) => (error ? t(ostheliaErrorKey(error)) : null);
}
