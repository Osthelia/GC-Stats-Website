/**
 * GC-Stats - data-explorer model-keys
 *
 * One card per provider: link, use or remove a key of one's own.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, Check, Info, Loader2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PasswordInput } from "@/components/ui/password-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { activateModelKey, listCustomModels, removeModelKey, saveModelKey, type KeyActionResult } from "@/lib/data-explorer/key-actions";
import type { OwnKey } from "@/lib/data-explorer/keys";
import type { ModelProvider } from "@/lib/data-explorer/nl-providers";
import { keyErrorField, MODEL_PROVIDER_NAMES } from "@/lib/data-explorer/types";

const SECONDARY_BUTTON =
  "inline-flex items-center gap-1.5 rounded-[9px] border border-neutral-700 px-3 py-2 text-[12.5px] font-semibold text-neutral-300 transition-all hover:border-[#e4ae22]/60 active:scale-[0.97] disabled:opacity-50";

const INPUT =
  "rounded-[9px] border border-neutral-700 bg-[var(--gcs-surface-2)] px-3 py-2 text-[13.5px] text-neutral-50 outline-none transition-colors focus:border-[#e4ae22]/60";
const LABEL = "text-[12px] font-semibold tracking-wide text-neutral-500 uppercase";

function ProviderCard({ id, name, linked, removeOnly }: { id: ModelProvider; name: string; linked: OwnKey | undefined; removeOnly: boolean }) {
  const t = useTranslations("dataExplorer.keys");
  const [key, setKey] = useState("");
  const [error, setError] = useState<Extract<KeyActionResult, { ok: false }>["error"] | null>(null);
  const [busy, setBusy] = useState<"save" | "activate" | "remove" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [baseUrl, setBaseUrl] = useState(linked?.endpoint?.baseUrl ?? "");
  const [model, setModel] = useState(linked?.endpoint?.model ?? "");
  const [models, setModels] = useState<string[] | null>(null);
  const [loadingModels, startLoading] = useTransition();
  const [pending, startTransition] = useTransition();
  const custom = id === "custom";

  function loadModels() {
    startLoading(async () => {
      try {
        const response = await listCustomModels(baseUrl, key);
        setModels(response.ok ? response.models : null);
        setError(response.ok ? null : response.error);
      } catch {
        setError("failed");
      }
    });
  }

  function run(kind: "save" | "activate" | "remove", action: () => Promise<KeyActionResult>) {
    setBusy(kind);
    startTransition(async () => {
      try {
        const response = await action();
        setError(response.ok ? null : response.error);
        if (response.ok) {
          setKey("");
          setReplacing(false);
        }
      } catch {
        setError("failed");
      }
      setConfirming(false);
    });
  }

  const spinner = (kind: typeof busy) => (pending && busy === kind ? <Loader2 className="size-3.5 animate-spin" /> : null);

  function setReplaceOpen(open: boolean) {
    if (pending) return;
    setReplacing(open);
    setKey("");
    setBaseUrl(linked?.endpoint?.baseUrl ?? "");
    setModel(linked?.endpoint?.model ?? "");
    setModels(null);
    setError(null);
  }

  const errorMessage = error && (
    <p role="alert" className="text-[12.5px] text-red-400">
      {t(`errors.${error}`)}
    </p>
  );
  const invalid = (field: ReturnType<typeof keyErrorField>) => error !== null && keyErrorField(error) === field;
  const fieldError = (field: ReturnType<typeof keyErrorField>) => invalid(field) && errorMessage;

  const fields = (
    <>
      {custom && (
        <>
          <div className="flex flex-col gap-1.5">
            <span className="flex items-center gap-1.5">
              <label htmlFor="model-base-url" className={LABEL}>
                {t("urlLabel")} <span className="text-red-400">*</span>
              </label>
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger type="button" aria-label={t("urlHelp")} className="text-neutral-500 transition-colors hover:text-neutral-200 active:scale-90">
                    <Info className="size-3.5" />
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs text-[12.5px]">{t("urlHelp")}</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </span>
            <input
              id="model-base-url"
              type="url"
              value={baseUrl}
              placeholder="https://api.example.com/v1"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={invalid("url")}
              onChange={(event) => {
                setBaseUrl(event.target.value);
                setModels(null);
                setError(null);
              }}
              className={INPUT}
            />
          </div>
          {fieldError("url")}
        </>
      )}
      <label className="flex flex-col gap-1.5">
        <span className={LABEL}>
          {t(linked ? "newKeyLabel" : "keyLabel")} <span className="text-red-400">*</span>
        </span>
        <PasswordInput
          value={key}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={invalid("key")}
          onChange={(event) => {
            setKey(event.target.value);
            setModels(null);
            setError(null);
          }}
          className={INPUT}
        />
      </label>
      {fieldError("key")}
      {custom && (
        <>
          <label className="flex flex-col gap-1.5">
            <span className={LABEL}>
              {t("modelLabel")} <span className="text-red-400">*</span>
            </span>
            <input
              type="text"
              value={model}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={invalid("model")}
              onChange={(event) => {
                setModel(event.target.value);
                setError(null);
              }}
              className={INPUT}
            />
          </label>
          {fieldError("model")}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={pending || loadingModels} onClick={loadModels} className={SECONDARY_BUTTON}>
              {loadingModels && <Loader2 className="size-3.5 animate-spin" />}
              {t("loadModels")}
            </button>
            {models && models.length > 0 && (
              <Select
                value={models.includes(model) ? model : null}
                onValueChange={(next) => {
                  if (!next) return;
                  setModel(next);
                  setError(null);
                }}
              >
                <SelectTrigger aria-label={t("pickModel")} className="min-w-52 max-w-full transition-all active:scale-[0.97]">
                  <SelectValue placeholder={t("pickModel")} />
                </SelectTrigger>
                <SelectContent>
                  {models.map((name) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {models && models.length === 0 && <p className="text-[12.5px] text-neutral-500">{t("noModels")}</p>}
          </div>
        </>
      )}
    </>
  );

  function submitKey(event: FormEvent) {
    event.preventDefault();
    run("save", () => saveModelKey(id, key, custom ? { baseUrl, model } : undefined));
  }

  return (
    <div className="space-y-3 rounded-2xl border border-neutral-800 bg-[var(--gcs-surface)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-neutral-50">{name}</h2>
        {linked?.active && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#e4ae22]/15 px-3 py-1 text-[12px] font-semibold text-[#e4ae22]">
            <Check className="size-3.5" />
            {t("inUse")}
          </span>
        )}
      </div>
      {linked?.endpoint && (
        <p className="text-[12.5px] break-all text-neutral-400">
          {linked.endpoint.model} · {linked.endpoint.baseUrl}
        </p>
      )}
      {linked && linked.status !== "ok" && (
        <p role="status" className="flex items-center gap-1.5 text-[12.5px] font-semibold text-red-400">
          <AlertTriangle className="size-3.5 shrink-0" />
          {t(`status.${linked.status}`)}
        </p>
      )}
      {linked ? (
        <>
          {!replacing && errorMessage}
          <div className="flex flex-wrap gap-2">
            {!removeOnly && (
              <button type="button" disabled={pending} onClick={() => setReplaceOpen(true)} className={SECONDARY_BUTTON}>
                {t("replace")}
              </button>
            )}
            {!removeOnly && !linked.active && (
              <button type="button" disabled={pending} onClick={() => run("activate", () => activateModelKey(id))} className={SECONDARY_BUTTON}>
                {spinner("activate")}
                {t("use")}
              </button>
            )}
            <button type="button" disabled={pending} onClick={() => setConfirming(true)} className={SECONDARY_BUTTON}>
              {spinner("remove")}
              {t("remove")}
            </button>
          </div>
          <Dialog open={replacing} onOpenChange={setReplaceOpen}>
            <DialogContent showCloseButton={false}>
              <DialogHeader>
                <DialogTitle>{t("replaceTitle", { provider: name })}</DialogTitle>
              </DialogHeader>
              <form noValidate onSubmit={submitKey} className="flex flex-col gap-3">
                {fields}
                <div className="flex flex-wrap justify-end gap-2">
                  <button type="button" disabled={pending} onClick={() => setReplaceOpen(false)} className={SECONDARY_BUTTON}>
                    {t("cancel")}
                  </button>
                  <button type="submit" disabled={pending} className={SECONDARY_BUTTON}>
                    {spinner("save")}
                    {t("replace")}
                  </button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </>
      ) : (
        <form noValidate onSubmit={submitKey} className="flex flex-col gap-2">
          {fields}
          <button type="submit" disabled={pending} className={`${SECONDARY_BUTTON} self-start`}>
            {spinner("save")}
            {t("link")}
          </button>
        </form>
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("removeTitle", { provider: name })}
        description={t("removeText")}
        confirmLabel={t("remove")}
        cancelLabel={t("cancel")}
        isPending={pending}
        onConfirm={() => run("remove", () => removeModelKey(id))}
      />
    </div>
  );
}

/** `removeOnly` is for an owner without access: only their stored keys, with nothing but removal. */
export function ModelKeys({ keys, removeOnly = false }: { keys: OwnKey[]; removeOnly?: boolean }) {
  const t = useTranslations("dataExplorer.keys");
  return (
    <div className="space-y-4">
      {MODEL_PROVIDER_NAMES.filter(({ id }) => !removeOnly || keys.some((k) => k.provider === id)).map(({ id, name }) => (
        <ProviderCard key={id} id={id} name={id === "custom" ? t("customName") : name} linked={keys.find((k) => k.provider === id)} removeOnly={removeOnly} />
      ))}
    </div>
  );
}
