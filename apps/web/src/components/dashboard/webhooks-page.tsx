/**
 * GC-Stats - webhooks-page
 *
 * Body of the dashboard webhooks pages: webhooks stay scoped per partner
 * key, a picker switches between the keys of the space.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Card, CardContent } from "@osthelia/dashboard-ui/components/card";
import { PageHeader } from "@osthelia/dashboard-ui/components/page-header";
import { WebhooksPanel } from "@/components/dashboard/webhooks-panel";
import { WebhookKeySelect } from "@/components/dashboard/webhook-key-select";
import { getCurrentUserId } from "@/lib/session";
import { countOwnerWebhookEndpoints, listRecentWebhookDeliveries, listWebhookEndpoints, listWebhookRegions } from "@/lib/webhooks/endpoints";
import { WEBHOOK_LIMITS } from "@/lib/webhooks/shared";
import { parseEntityId } from "@/lib/entity-id";
import { getPartnerAccount, type ApiKeyOwner } from "@/lib/partner-api/accounts";
import type { DashboardApiKeyRow } from "@/lib/dashboard-api-keys";

export async function DashboardWebhooksPage({
  locale,
  keys,
  requestedKey,
  basePath,
  organizationId,
}: {
  locale: string;
  keys: DashboardApiKeyRow[];
  requestedKey: string | undefined;
  /** Path of the webhooks page, the key switcher adds `?key=`. */
  basePath: string;
  organizationId: number | null;
}) {
  const t = await getTranslations({ locale, namespace: "dashboard.webhooks" });
  const partnerKeys = keys.filter((k) => k.kind === "partner");
  const requestedId = requestedKey ? parseEntityId(requestedKey) : null;
  const selected = partnerKeys.find((k) => k.id === requestedId) ?? partnerKeys[0] ?? null;

  const owner: ApiKeyOwner | null = !selected
    ? null
    : organizationId === null
      ? { type: "user", userId: (await getCurrentUserId())! }
      : { type: "organization", organizationId };
  const [accountEndpoints, account] = owner ? await Promise.all([countOwnerWebhookEndpoints(owner), getPartnerAccount(owner)]) : [0, null];
  const [endpoints, deliveries, regions] = selected
    ? await Promise.all([listWebhookEndpoints(selected.id), listRecentWebhookDeliveries(selected.id), listWebhookRegions()])
    : [[], [], []];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        variant="plain"
        title={t("pageTitle")}
        subtitle={t("pageSubtitle")}
        actions={selected && <WebhookKeySelect keys={partnerKeys} selectedId={selected.id} basePath={basePath} label={t("keySwitcher")} />}
      />

      {!selected ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">{t("noPartnerKey")}</p>
            <Button variant="outline" size="sm" asChild>
              <Link href="/developers-doc">{t("requestPartnerKey")}</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <WebhooksPanel
          key={selected.id}
          scope={{ apiKeyId: selected.id, organizationId }}
          endpoints={endpoints}
          deliveries={deliveries}
          regions={regions}
          keyActive={selected.isActive}
          partnerAccess={account !== null}
          accountFull={accountEndpoints >= WEBHOOK_LIMITS.endpointsPerAccount}
        />
      )}
    </div>
  );
}
