"use client";

/**
 * GC-Stats - api-explorer
 *
 * Interactive API reference: browse the endpoints and call them from the
 * browser with your own key, which is only held in memory.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ChevronDown, Copy, Info, Loader2, Send } from "lucide-react";
import { GAME_INFO, isGameSlug } from "@gc-stats/db/game";
import type { ApiOperation, ApiParameter } from "@/lib/api-docs/operations";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { postCurl } from "@/lib/api-docs/curl";
import { stripAccents } from "@/lib/search-typo";
import { cn } from "@/lib/utils";

const BUTTON = "inline-flex items-center gap-2 rounded-[9px] px-3.5 py-2 text-[13px] font-semibold transition-all active:scale-[0.97]";
const PILL = "rounded-full border px-3 py-1.5 text-xs font-bold transition-all active:scale-[0.96]";
const UNSET = "__unset__";
// PasswordInput comes without a style of its own, this is the look of Input.
const FIELD =
  "h-8 min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

type Result = { status: number; duration: number; body: string };

export function ApiExplorer({ operations }: { operations: ApiOperation[] }) {
  const t = useTranslations("apiDocs");
  const games = useMemo(() => [...new Set(operations.map((operation) => operation.game))], [operations]);
  const [game, setGame] = useState(games[0] ?? "");
  const [apiKey, setApiKey] = useState("");
  const [query, setQuery] = useState("");
  const [showDeprecated, setShowDeprecated] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const needle = stripAccents(query.trim().toLowerCase());
  const shown = operations.filter(
    (operation) =>
      operation.game === game &&
      (showDeprecated || !operation.deprecated) &&
      (!needle || stripAccents(`${operation.path} ${operation.summary}`.toLowerCase()).includes(needle)),
  );
  const tags = [...new Set(shown.map((operation) => operation.tag))];

  return (
    <div className="space-y-8">
      <div className="space-y-4 rounded-2xl border border-neutral-800 bg-[var(--gcs-surface)] p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="space-y-1.5">
            <span className="text-xs font-semibold text-neutral-400">{t("apiKey")}</span>
            <PasswordInput value={apiKey} onChange={(e) => setApiKey(e.target.value)} autoComplete="off" spellCheck={false} className={FIELD} />
          </label>
          <label className="space-y-1.5">
            <span className="text-xs font-semibold text-neutral-400">{t("search")}</span>
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("searchPlaceholder")} />
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {games.length > 1 &&
              games.map((entry) => (
                <button
                  key={entry}
                  type="button"
                  aria-pressed={entry === game}
                  onClick={() => setGame(entry)}
                  className={cn(
                    PILL,
                    entry === game ? "border-[#e4ae22] bg-[#e4ae22] text-[#0e0e0e]" : "border-neutral-800 text-neutral-300 hover:bg-[var(--gcs-hover)]",
                  )}
                >
                  {isGameSlug(entry) ? GAME_INFO[entry].name : entry}
                </button>
              ))}
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-neutral-400">
            <Switch checked={showDeprecated} onCheckedChange={setShowDeprecated} />
            {t("showDeprecated")}
          </label>
        </div>
      </div>

      {shown.length === 0 && <p className="py-10 text-center text-sm text-neutral-500">{t("noResults")}</p>}

      {tags.map((tag) => (
        <section key={tag} className="space-y-2">
          <h2 className="text-[13px] font-black tracking-widest text-neutral-500 uppercase">{tag}</h2>
          {shown
            .filter((operation) => operation.tag === tag)
            .map((operation) => {
              const id = `${operation.method} ${operation.path}`;
              return <Endpoint key={id} operation={operation} apiKey={apiKey} open={open === id} onToggle={() => setOpen(open === id ? null : id)} />;
            })}
        </section>
      ))}
    </div>
  );
}

/** Path and query of a call, empty optional parameters left out. */
function requestPath(operation: ApiOperation, values: Record<string, string>): string {
  const query = new URLSearchParams();
  let path = operation.path;
  for (const parameter of operation.parameters) {
    const value = (values[parameter.name] ?? "").trim();
    if (!value) continue;
    if (parameter.in === "path") path = path.replace(`{${parameter.name}}`, encodeURIComponent(value));
    else query.set(parameter.name, value);
  }
  return `/api${path}${query.size ? `?${query}` : ""}`;
}

function Endpoint({ operation, apiKey, open, onToggle }: { operation: ApiOperation; apiKey: string; open: boolean; onToggle: () => void }) {
  const t = useTranslations("apiDocs");
  const [values, setValues] = useState<Record<string, string>>({});
  const [body, setBody] = useState(operation.body ?? "");
  const [invalidBody, setInvalidBody] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  async function send() {
    const empty = operation.parameters.filter((p) => p.required && !(values[p.name] ?? "").trim()).map((p) => p.name);
    setMissing(apiKey.trim() ? empty : [...empty, "x-api-key"]);
    let badBody = false;
    if (operation.body !== null) {
      try {
        JSON.parse(body);
      } catch {
        badBody = true;
      }
    }
    setInvalidBody(badBody);
    if (empty.length > 0 || !apiKey.trim() || badBody) return;
    setLoading(true);
    const startedAt = performance.now();
    try {
      const response = await fetch(requestPath(operation, values), {
        method: operation.method,
        headers: { "x-api-key": apiKey.trim(), ...(operation.body === null ? {} : { "content-type": "application/json" }) },
        body: operation.body === null ? undefined : body,
      });
      const text = await response.text();
      let answer = text;
      try {
        answer = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // Not JSON (a proxy error page): shown as received.
      }
      setResult({ status: response.status, duration: Math.round(performance.now() - startedAt), body: answer });
    } catch {
      setResult(null);
      toast.error(t("networkError"));
    } finally {
      setLoading(false);
    }
  }

  async function copyCurl() {
    const url = `${window.location.origin}${requestPath(operation, values)}`;
    const command = operation.body === null ? `curl -H "x-api-key: YOUR_API_KEY" "${url}"` : postCurl(url, body);
    try {
      await navigator.clipboard.writeText(command);
      toast.success(t("copied"));
    } catch {
      toast.error(t("copyFailed"));
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border border-neutral-800 bg-[var(--gcs-surface)]">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left transition-colors hover:bg-[var(--gcs-hover)] active:opacity-80"
      >
        <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-400">{operation.method}</span>
        <code className={cn("font-mono text-[13px] break-all text-neutral-100", operation.deprecated && "text-neutral-500 line-through")}>
          {operation.path}
        </code>
        {operation.deprecated && <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-400">{t("deprecated")}</span>}
        <span className="ml-auto text-[12.5px] text-neutral-500">{operation.summary}</span>
        <ChevronDown className={cn("size-4 flex-none text-neutral-500 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="space-y-5 border-t border-neutral-800 px-4 py-4">
          {operation.replacedBy && (
            <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-[13px] text-amber-300">{t("replacedBy", { path: operation.replacedBy })}</p>
          )}
          {operation.description && <p className="text-sm text-neutral-400">{operation.description}</p>}

          {operation.parameters.length > 0 && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {operation.parameters.map((parameter) => (
                <ParameterField
                  key={`${parameter.in}:${parameter.name}`}
                  parameter={parameter}
                  value={values[parameter.name] ?? ""}
                  invalid={missing.includes(parameter.name)}
                  onChange={(value) => setValues((previous) => ({ ...previous, [parameter.name]: value }))}
                />
              ))}
            </div>
          )}

          {operation.body !== null && (
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-neutral-400">
                {t("body")} <span className="text-red-400">*</span>
              </span>
              <textarea
                value={body}
                rows={Math.min(body.split("\n").length, 20)}
                spellCheck={false}
                aria-invalid={invalidBody}
                onChange={(e) => {
                  setBody(e.target.value);
                  setInvalidBody(false);
                }}
                className={cn(FIELD, "h-auto w-full resize-y py-2 font-mono text-[12px]")}
              />
              {invalidBody && (
                <span role="alert" className="block text-[13px] text-red-400">
                  {t("bodyInvalid")}
                </span>
              )}
            </label>
          )}

          {missing.includes("x-api-key") && (
            <p role="alert" className="text-[13px] text-red-400">
              {t("apiKeyRequired")}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={send}
              disabled={loading}
              aria-busy={loading}
              className={cn(BUTTON, "bg-[#e4ae22] text-[#0e0e0e] hover:bg-[#f0bc33] disabled:cursor-wait disabled:opacity-70")}
            >
              {loading ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              {t("send")}
            </button>
            <button
              type="button"
              onClick={copyCurl}
              className={cn(BUTTON, "border border-neutral-700 bg-[var(--gcs-surface-2)] text-neutral-200 hover:bg-[var(--gcs-hover)]")}
            >
              <Copy className="size-4" />
              {t("copyCurl")}
            </button>
            <code className="font-mono text-[12px] break-all text-neutral-500">{requestPath(operation, values)}</code>
          </div>

          {result && (
            <div className="space-y-1.5">
              <p className="text-[13px] font-semibold text-neutral-300">
                <span className={result.status < 400 ? "text-emerald-400" : "text-red-400"}>{result.status}</span> · {result.duration} ms
              </p>
              <CodeBlock>{result.body}</CodeBlock>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="min-w-0 space-y-1.5">
              <h3 className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">{t("responseShape")}</h3>
              <CodeBlock>{JSON.stringify(operation.shape, null, 2)}</CodeBlock>
            </div>
            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">{t("statusCodes")}</h3>
              <ul className="space-y-1">
                {operation.responses.map((response) => (
                  <li key={response.status} className="flex gap-3 text-[13px] text-neutral-400">
                    <code className="font-mono text-neutral-200">{response.status}</code>
                    {response.description}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ParameterField({
  parameter,
  value,
  invalid,
  onChange,
}: {
  parameter: ApiParameter;
  value: string;
  invalid: boolean;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("apiDocs");
  return (
    <div className="flex flex-col gap-1.5">
      <span className="flex items-center font-mono text-[12px] whitespace-pre text-neutral-300">
        {parameter.name}
        {parameter.required && <span className="text-red-500"> *</span>}
        <span className="ml-2 text-neutral-600">
          {parameter.in} · {parameter.type}
        </span>
        {parameter.description && (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger
                type="button"
                aria-label={parameter.description}
                className="ml-2 text-neutral-500 transition-colors hover:text-neutral-200 active:scale-90"
              >
                <Info className="size-3.5" />
              </TooltipTrigger>
              <TooltipContent className="max-w-xs text-[12.5px] font-normal">{parameter.description}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
      </span>
      {parameter.options ? (
        <Select value={value || UNSET} onValueChange={(next) => onChange(next === UNSET ? "" : String(next))}>
          <SelectTrigger className="w-full" aria-label={parameter.name}>
            <SelectValue>{value || "-"}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={UNSET}>-</SelectItem>
            {parameter.options.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={parameter.example} aria-label={parameter.name} aria-invalid={invalid} />
      )}
      {invalid && <span className="text-[12px] text-red-400">{t("required")}</span>}
    </div>
  );
}

function CodeBlock({ children }: { children: string }) {
  return (
    <pre className="max-h-96 overflow-auto rounded-lg border border-neutral-800 bg-black/30 px-3 py-2 font-mono text-[12px] leading-relaxed text-neutral-200">
      {children}
    </pre>
  );
}
