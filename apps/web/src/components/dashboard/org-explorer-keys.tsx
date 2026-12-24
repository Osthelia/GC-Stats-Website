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
import { InfoIcon, XIcon } from "lucide-react";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Combobox } from "@osthelia/dashboard-ui/components/combobox";
import { Card, CardContent, CardHeader, CardTitle } from "@osthelia/dashboard-ui/components/card";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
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
  listOrgCustomModels,
  removeOrgKey,
  saveOrgKey,
  searchOrgExplorerMembers,
  type OrgBlockError,
  type OrgBlockResult,
  type OrgKeyError,
  type OrgKeyResult,
} from "@/lib/data-explorer/org-actions";
import { keyErrorField, MODEL_PROVIDER_NAMES } from "@/lib/data-explorer/types";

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
  const [baseUrl, setBaseUrl] = useState(linked?.endpoint?.baseUrl ?? "");
  const [model, setModel] = useState(linked?.endpoint?.model ?? "");
  const [models, setModels] = useState<string[] | null>(null);
  const [loadingModels, startLoading] = useTransition();
  const [pending, startTransition] = useTransition();
  const custom = id === "custom";
  const fieldError = (field: ReturnType<typeof keyErrorField>) => (error && keyErrorField(error) === field ? t(`errors.${error}`) : null);

  function loadModels() {
    startLoading(async () => {
      try {
        const response = await listOrgCustomModels(organizationId, baseUrl, key);
        setModels(response.ok ? response.models : null);
        setError(response.ok ? null : response.error);
      } catch {
        setError("failed");
      }
    });
  }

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
  // A saved model, or one typed by hand, stays selectable without a loaded list.
  const modelOptions = (models ?? (model ? [model] : [])).map((value) => ({ value, label: value }));

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2">
          {name}
          {linked?.active && <Badge>{t("inUse")}</Badge>}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {linked?.endpoint && (
          <p className="text-sm break-all text-muted-foreground">
            {linked.endpoint.model} · {linked.endpoint.baseUrl}
          </p>
        )}
        {linked && linked.status !== "ok" && (
          <Badge variant="destructive" className="self-start whitespace-normal">
            {t(`status.${linked.status}`)}
          </Badge>
        )}
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            run("save", () => saveOrgKey(organizationId, id, key, custom ? { baseUrl, model } : undefined));
          }}
          className="flex flex-col gap-3"
        >
          {custom && (
            <div className="flex items-start gap-2">
              <div className="flex-1">
                <AdminField label={t("urlLabel")} htmlFor={`${inputId}-url`} required error={fieldError("url")}>
                  <Input
                    id={`${inputId}-url`}
                    type="url"
                    value={baseUrl}
                    placeholder="https://api.example.com/v1"
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={!!fieldError("url")}
                    onChange={(event) => {
                      setBaseUrl(event.target.value);
                      setModels(null);
                      setError(null);
                    }}
                  />
                </AdminField>
              </div>
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger
                    type="button"
                    aria-label={t("urlHelp")}
                    className="text-muted-foreground transition-colors hover:text-foreground active:scale-90"
                  >
                    <InfoIcon className="size-4" />
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs">{t("urlHelp")}</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
          )}
          <AdminField label={t(linked ? "newKeyLabel" : "keyLabel")} htmlFor={inputId} required error={fieldError("key")}>
            <Input
              id={inputId}
              type="password"
              value={key}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={!!fieldError("key")}
              onChange={(event) => {
                setKey(event.target.value);
                setModels(null);
                setError(null);
              }}
            />
          </AdminField>
          {custom && (
            <>
              <AdminField label={t("modelLabel")} htmlFor={`${inputId}-model`} required error={fieldError("model")}>
                <Combobox
                  id={`${inputId}-model`}
                  options={modelOptions}
                  value={model}
                  onValueChange={(next) => {
                    setModel(next);
                    setError(null);
                  }}
                  labels={{
                    placeholder: t("pickModel"),
                    search: t("searchModel"),
                    empty: t("noModels"),
                    custom: t("typeModel"),
                    customPlaceholder: t("modelLabel"),
                    backToList: t("backToList"),
                    idle: "",
                    loading: "",
                    openLink: "",
                  }}
                  searchable
                  allowCustom
                  invalid={!!fieldError("model")}
                />
              </AdminField>
              <Button type="button" variant="outline" size="sm" className="self-start" disabled={pending || loadingModels} onClick={loadModels}>
                {loadingModels && <Spinner />}
                {t("loadModels")}
              </Button>
            </>
          )}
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
  const t = useTranslations("dataExplorer.keys");
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {MODEL_PROVIDER_NAMES.map(({ id, name }) => (
        <ProviderCard
          key={id}
          organizationId={organizationId}
          id={id}
          name={id === "custom" ? t("customName") : name}
          linked={keys.find((k) => k.provider === id)}
          blocks={blocks.filter((b) => b.provider === id)}
        />
      ))}
    </div>
  );
}
