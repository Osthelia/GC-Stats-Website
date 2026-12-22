/**
 * GC-Stats - account-settings
 *
 * The sign-in side of the account settings, from Osthelia ID. The cards that are GC-Stats' own (notifications) come in as children.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useLinkedAccounts, usePasskeys, useProfile, useSession, useSessions } from "@osthelia/auth/react";
import { useLocale } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { useState, type ReactNode } from "react";
import { DataSection } from "./data-section";
import { EmailSection } from "./email-section";
import { LinkedAccountsSection } from "./linked-accounts-section";
import { OstheliaAuth } from "./osthelia-auth";
import { PasskeysSection } from "./passkeys-section";
import { PasswordSection } from "./password-section";
import { SessionsSection } from "./sessions-section";
import { TwoFactorSection } from "./two-factor-section";

/** `linked` and `linkError` are what the page was opened with after linking a Discord, Twitch or X account. */
export function OstheliaAccountSettings({ linked, linkError, children }: { linked?: string; linkError?: string; children?: ReactNode }) {
  // The hooks of the package load once: a new key makes every section load again.
  const [version, setVersion] = useState(0);
  return (
    <OstheliaAuth>
      <Sections key={version} linked={linked} linkError={linkError} reload={() => setVersion((value) => value + 1)}>
        {children}
      </Sections>
    </OstheliaAuth>
  );
}

function Sections({ linked, linkError, reload, children }: { linked?: string; linkError?: string; reload: () => void; children?: ReactNode }) {
  const locale = useLocale();
  const router = useRouter();
  const { profile } = useProfile();
  const { session, refresh } = useSession();
  const accounts = useLinkedAccounts();
  const passkeys = usePasskeys();
  const sessions = useSessions();

  const hasPassword = accounts.accounts?.some((account) => account.providerId === "credential") ?? false;
  const social = accounts.accounts?.filter((account) => account.providerId !== "credential") ?? [];
  // The last way to sign in can't be removed: the server refuses it too, this only hides the button.
  const methods = (hasPassword ? 1 : 0) + social.length + (passkeys.passkeys?.length ?? 0);
  const canRemoveAMethod = methods > 1;
  const returnTo = `/${locale}/settings/account`;

  return (
    <>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <div className="flex flex-col gap-5">
          <EmailSection email={profile?.email ?? ""} verified={profile?.email_verified ?? false} />
          <PasswordSection hasPassword={hasPassword} onChanged={() => !hasPassword && reload()} />
          <TwoFactorSection hasPassword={hasPassword} enabled={Boolean(session?.user.twoFactorEnabled)} onChanged={() => void refresh()} />
        </div>
        <div className="flex flex-col gap-5">
          <LinkedAccountsSection
            accounts={social}
            canUnlink={canRemoveAMethod}
            pending={accounts.pending}
            error={accounts.error}
            linkedNotice={linked}
            linkErrorNotice={linkError}
            link={(provider) => void accounts.link({ provider, callbackURL: `${returnTo}?linked=${provider}`, errorCallbackURL: returnTo })}
            unlink={(account) => void accounts.unlink({ providerId: account.providerId, accountId: account.accountId })}
          />
          <PasskeysSection
            passkeys={passkeys.passkeys ?? []}
            canDelete={canRemoveAMethod}
            pending={passkeys.pending}
            error={passkeys.error}
            add={() => void passkeys.add()}
            remove={(id) => void passkeys.remove({ id })}
          />
          <SessionsSection
            sessions={sessions.sessions ?? []}
            pending={sessions.pending}
            error={sessions.error}
            revoke={(id) => void sessions.revoke(id)}
            revokeAll={() => void sessions.revokeAll().then((result) => !result.error && router.push("/login"))}
          />
          {children}
        </div>
      </div>

      <div className="mt-5">
        <DataSection hasPassword={hasPassword} />
      </div>
    </>
  );
}
