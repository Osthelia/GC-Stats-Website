/**
 * GC-Stats - org-explorer-keys
 *
 * The model keys of an organization: one card per provider, with the
 * members who may not use it.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { XIcon } from "lucide-react";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@osthelia/dashboard-ui/components/card";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { UserPicker } from "@/components/admin/user-picker";
import { useRouter } from "@/i18n/navigation";
import type { OrgKeyBlock, OwnKey } from "@/lib/data-explorer/keys";
import type { ModelProvider } from "@/lib/data-explorer/nl-providers";
import {
  activateOrgKey,
  allowOrgKey,
  forbidOrgKey,
  removeOrgKey,
  saveOrgKey,
  searchOrgExplorerMembers,
  type OrgBlockError,
  type OrgBlockResult,
  type OrgKeyError,
  type OrgKeyResult,
} from "@/lib/data-explorer/org-actions";
import { MODEL_PROVIDER_NAMES } from "@/lib/data-explorer/types";

type Kind = "save" | "activate" | "remove";

function KeyBlocks({ organizationId, provider, blocks }: { organizationId: number; provider: ModelProvider; blocks: OrgKeyBlock[] }) {
  const t = useTranslations("dashboard.dataExplorer");
  const router = useRouter();
  const [user, setUser] = useState<{ id: string; username: string | null } | null>(null);
  const [error, setError] = useState<OrgBlockError | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(target: string, action: () => Promise<OrgBlockResult>, done: string) {
    setBusy(target);
    startTransition(async () => {
      try {
        const response = await action();
        setError(response.ok ? null : response.error);
        if (response.ok) {
          setUser(null);
          router.refresh();
          toast.success(done);
        }
      } catch {
        setError("failed");
      }
    });
  }

  const inputId = `org-explorer-block-${provider}`;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        run("add", () => forbidOrgKey(organizationId, provider, user?.id), t("blocks.forbidden"));
      }}
      className="flex flex-col gap-3 border-t pt-4"
    >
      <AdminField label={t("blocks.label")} htmlFor={inputId} required error={error ? t(`blocks.errors.${error}`) : null}>
        <UserPicker
          id={inputId}
          value={user}
          onChange={(next) => {
            setUser(next);
            setError(null);
          }}
          placeholder={t("userPlaceholder")}
          searchPlaceholder={t("userSearch")}
          noResultsLabel={t("userNoResults")}
          search={(q) => searchOrgExplorerMembers(organizationId, q)}
          invalid={!!error}
        />
      </AdminField>
      <Button type="submit" variant="outline" size="sm" className="self-start" disabled={pending}>
        {pending && busy === "add" && <Spinner />}
        {t("blocks.forbid")}
      </Button>
      {blocks.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("blocks.empty")}</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {blocks.map((block) => (
            <li key={block.userId}>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={pending}
                aria-label={t("blocks.allow", { name: block.username ?? "-" })}
                title={t("blocks.allow", { name: block.username ?? "-" })}
                onClick={() => run(block.userId, () => allowOrgKey(organizationId, provider, block.userId), t("blocks.allowed"))}
              >
                {block.username ?? "-"}
                {pending && busy === block.userId ? <Spinner /> : <XIcon />}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

function ProviderCard({
  organizationId,
  id,
  name,
  linked,
  blocks,
}: {
  organizationId: number;
  id: ModelProvider;
  name: string;
  linked: OwnKey | undefined;
  blocks: OrgKeyBlock[];
}) {
  const t = useTranslations("dataExplorer.keys");
  const router = useRouter();
  const [key, setKey] = useState("");
  const [error, setError] = useState<OrgKeyError | null>(null);
  const [busy, setBusy] = useState<Kind | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  function run(kind: Kind, action: () => Promise<OrgKeyResult>) {
    setBusy(kind);
    startTransition(async () => {
      try {
        const response = await action();
        setError(response.ok ? null : response.error);
        if (response.ok) {
          setKey("");
          router.refresh();
          toast.success(t(`done.${kind}`));
        }
      } catch {
        setError("failed");
      }
      setConfirming(false);
    });
  }

  const spinner = (kind: Kind) => (pending && busy === kind ? <Spinner /> : null);
  const inputId = `org-explorer-key-${id}`;

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2">
          {name}
          {linked?.active && <Badge>{t("inUse")}</Badge>}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {linked && linked.status !== "ok" && (
          <Badge variant="destructive" className="self-start whitespace-normal">
            {t(`status.${linked.status}`)}
          </Badge>
        )}
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            run("save", () => saveOrgKey(organizationId, id, key));
          }}
          className="flex flex-col gap-3"
        >
          <AdminField label={t(linked ? "newKeyLabel" : "keyLabel")} htmlFor={inputId} required error={error ? t(`errors.${error}`) : null}>
            <Input
              id={inputId}
              type="password"
              value={key}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={!!error}
              onChange={(event) => {
                setKey(event.target.value);
                setError(null);
              }}
            />
          </AdminField>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              {spinner("save")}
              {t(linked ? "replace" : "link")}
            </Button>
            {linked && !linked.active && (
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run("activate", () => activateOrgKey(organizationId, id))}>
                {spinner("activate")}
                {t("use")}
              </Button>
            )}
            {linked && (
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => setConfirming(true)}>
                {spinner("remove")}
                {t("remove")}
              </Button>
            )}
          </div>
        </form>
        {linked && <KeyBlocks organizationId={organizationId} provider={id} blocks={blocks} />}
      </CardContent>
      <AdminConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("removeTitle", { provider: name })}
        description={t("removeText")}
        confirmLabel={t("remove")}
        cancelLabel={t("cancel")}
        onConfirm={() => run("remove", () => removeOrgKey(organizationId, id))}
        pending={pending}
        destructive
      />
    </Card>
  );
}

export function OrgExplorerKeys({ organizationId, keys, blocks }: { organizationId: number; keys: OwnKey[]; blocks: OrgKeyBlock[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {MODEL_PROVIDER_NAMES.map(({ id, name }) => (
        <ProviderCard key={id} organizationId={organizationId} id={id} name={name} linked={keys.find((k) => k.provider === id)} blocks={blocks.filter((b) => b.provider === id)} />
      ))}
    </div>
  );
}
