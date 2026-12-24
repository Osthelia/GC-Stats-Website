/**
 * GC-Stats - data-explorer ask
 *
 * A question in plain language: who it is charged to, with which key,
 * the form, how it was
 * understood, the result.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Loader2, Sparkles } from "lucide-react";
import { ExplorerResults } from "@/components/data-explorer/results";
import { useMemberLabel } from "@/components/data-explorer/use-member-label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Link, useRouter } from "@/i18n/navigation";
import { askQuestion } from "@/lib/data-explorer/ask";
import { MAX_QUESTION_LENGTH, type ExplorerKeyChoice, type ExplorerPayer, type Interpretation, type QuestionResult } from "@/lib/data-explorer/types";

const EXAMPLES = ["example1", "example2", "example3"] as const;

function Understood({ interpretation }: { interpretation: Interpretation }) {
  const t = useTranslations("dataExplorer");
  const memberLabel = useMemberLabel();
  return (
    <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
      <span className="text-neutral-500">{t("ask.understoodAs")}</span>
      <span className="rounded-full border border-[#e4ae22]/40 px-3 py-1 text-neutral-100">{t(`views.${interpretation.view}`)}</span>
      {interpretation.filters.map((filter, index) => (
        <span key={index} className="rounded-full border border-neutral-700 px-3 py-1 text-neutral-300">
          {memberLabel(filter.member)} <span className="text-neutral-500">{t(`operators.${filter.operator}`)}</span>{" "}
          {filter.values.join(filter.operator === "inDateRange" ? " - " : ", ")}
        </span>
      ))}
    </div>
  );
}

export type KeyOption = { value: ExplorerKeyChoice; label: string; status: string; available: boolean };
/** Who a question can be charged to, with what can answer it for them, preferred first. */
export type PayerOption = { value: ExplorerPayer; label: string; keys: KeyOption[] };

function Choice({
  label,
  items,
  value,
  disabled,
  onChange,
}: {
  label: string;
  items: Record<string, string>;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[12px] font-semibold tracking-wide text-neutral-500 uppercase">
        {label} <span className="text-red-400">*</span>
      </span>
      <Select items={items} value={value} disabled={disabled} onValueChange={(next) => next && onChange(next)}>
        <SelectTrigger aria-label={label} className="min-w-52 transition-all active:scale-[0.97]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(items).map(([item, name]) => (
            <SelectItem key={item} value={item}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function ExplorerAsk({ payers }: { payers: PayerOption[] }) {
  const t = useTranslations("dataExplorer");
  const router = useRouter();
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<QuestionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const [chosenPayer, setChosenPayer] = useState<ExplorerPayer | null>(null);
  const [chosenKey, setChosenKey] = useState<ExplorerKeyChoice | null>(null);
  // An organization or a key may be removed between two renders: fall back on the first one able to answer.
  const payer = payers.find((p) => p.value === chosenPayer) ?? payers.find((p) => p.keys.some((k) => k.available)) ?? payers[0]!;
  const key = payer.keys.find((k) => k.value === chosenKey) ?? payer.keys.find((k) => k.available) ?? payer.keys[0]!;

  function ask() {
    startTransition(async () => {
      try {
        setChosenPayer(payer.value);
        setChosenKey(key.value);
        setResult(await askQuestion(question, payer.value, key.value));
      } catch {
        setResult({ status: "error", code: "failed" });
      }
      // The remaining questions are rendered by the server.
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) ask();
        }}
        className="space-y-3 rounded-2xl border border-neutral-800 bg-[var(--gcs-surface)] p-5"
      >
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          {payers.length > 1 && (
            <Choice
              label={t("ask.payer")}
              items={Object.fromEntries(payers.map((p) => [String(p.value), p.label]))}
              value={String(payer.value)}
              disabled={pending}
              onChange={(value) => {
                setChosenPayer(value === "personal" ? "personal" : Number(value));
                setChosenKey(null);
                setResult(null);
              }}
            />
          )}
          <Choice
            label={t("ask.key")}
            items={Object.fromEntries(payer.keys.map((k) => [k.value, k.label]))}
            value={key.value}
            disabled={pending}
            onChange={(value) => {
              setChosenKey(value as ExplorerKeyChoice);
              setResult(null);
            }}
          />
          <p className="text-[12.5px] text-neutral-500">{key.status}</p>
        </div>
        <label className="flex flex-col gap-2">
          <span className="text-[12px] font-semibold tracking-wide text-neutral-500 uppercase">
            {t("ask.label")} <span className="text-red-400">*</span>
          </span>
          <textarea
            value={question}
            rows={3}
            maxLength={MAX_QUESTION_LENGTH}
            placeholder={t("ask.placeholder")}
            aria-invalid={result?.status === "invalid"}
            onChange={(event) => {
              setQuestion(event.target.value);
              if (result?.status === "invalid") setResult(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            className="w-full resize-y rounded-[9px] border border-neutral-700 bg-[var(--gcs-surface-2)] px-3 py-2.5 text-[14px] text-neutral-50 outline-none transition-colors focus:border-[#e4ae22]/60"
          />
        </label>
        {result?.status === "invalid" && (
          <p role="alert" className="text-[12.5px] text-red-400">
            {t(`errors.question.${result.error}`, { max: MAX_QUESTION_LENGTH })}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] text-neutral-500">{t("ask.examplesTitle")}</span>
          {EXAMPLES.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setQuestion(t(`ask.${key}`))}
              className="rounded-full border border-neutral-700 px-3 py-1.5 text-start text-[12.5px] text-neutral-400 transition-all hover:border-[#e4ae22]/60 hover:text-neutral-200 active:scale-[0.97]"
            >
              {t(`ask.${key}`)}
            </button>
          ))}
        </div>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-[9px] bg-[#e4ae22] px-5 py-2.5 text-[13.5px] font-semibold text-[#0e0e0e] transition-all hover:bg-[#f0bc33] active:scale-[0.97] disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          {pending ? t("ask.submitting") : t("ask.submit")}
        </button>
      </form>

      {!pending && result?.status === "ok" && <Understood interpretation={result.interpretation} />}
      {!pending && result?.status === "error" && (
        <div role="alert" className="rounded-2xl border border-red-500/30 bg-red-500/10 px-5 py-4 text-sm text-red-300">
          <p>{t(`errors.${result.code}`, { name: result.name ?? "" })}</p>
          {["quota", "keyRejected", "keyExhausted", "platformBudget"].includes(result.code) && (
            <Link href="/settings/data-explorer" className="mt-2 inline-block font-semibold underline transition-opacity active:opacity-70">
              {t("ask.manageKeys")}
            </Link>
          )}
          {result.requestId && <p className="mt-1 text-xs text-red-300/70">{t("errors.reference", { id: result.requestId })}</p>}
        </div>
      )}
      <ExplorerResults result={result?.status === "ok" ? result : null} pending={pending} />
    </div>
  );
}
