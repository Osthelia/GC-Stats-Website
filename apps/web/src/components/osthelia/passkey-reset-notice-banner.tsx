/**
 * GC-Stats - passkey-reset-notice-banner
 *
 * The passkey reset notice with its answers saved in `users.preferences`.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { clearPasskeyResetNotice, snoozePasskeyResetNotice } from "@/actions/passkey-reset-notice";
import { PasskeyResetNotice } from "./passkey-reset-notice";

export function PasskeyResetNoticeBanner({ applies }: { applies: boolean }) {
  return <PasskeyResetNotice applies={applies} onDismiss={() => void snoozePasskeyResetNotice()} onAdded={() => void clearPasskeyResetNotice()} />;
}
