/**
 * GC-Stats - finance-ledger
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo } from "react";
import { useTranslations, useLocale } from "next-intl";
import { SectionCard, SmallCard, icons } from "@/components/legal/ui";
import { FINANCE_CATEGORIES } from "@/lib/finance-categories";
import type { OstheliaFinanceEntry } from "@/lib/osthelia-website";

export function FinanceLedger({ entries }: { entries: OstheliaFinanceEntry[] }) {
  const t = useTranslations("financePage");
  const locale = useLocale();

  const money = useMemo(() => new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" }), [locale]);
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }), [locale]);

  const categoryLabel = (category: string) =>
    (FINANCE_CATEGORIES as readonly string[]).includes(category) ? t(`category.${category as (typeof FINANCE_CATEGORIES)[number]}`) : category;

  const { avgIncome, avgExpense, avgNet, monthCount } = useMemo(() => {
    const monthlyTotals = new Map<string, { income: number; expense: number }>();
    // Entries paid from a prepaid balance were counted when the balance was topped up.
    for (const entry of entries.filter((e) => !e.paidFromBalance)) {
      const month = entry.date.slice(0, 7);
      const bucket = monthlyTotals.get(month) ?? { income: 0, expense: 0 };
      const amount = entry.amount;
      if (entry.type === "income") bucket.income += amount;
      else bucket.expense += amount;
      monthlyTotals.set(month, bucket);
    }
    const count = monthlyTotals.size || 1;
    const totalIncome = [...monthlyTotals.values()].reduce((sum, m) => sum + m.income, 0);
    const totalExpense = [...monthlyTotals.values()].reduce((sum, m) => sum + m.expense, 0);
    const income = totalIncome / count;
    const expense = totalExpense / count;
    return { avgIncome: income, avgExpense: expense, avgNet: income - expense, monthCount: monthlyTotals.size };
  }, [entries]);

  return (
    <>
      <div className="grid grid-cols-1 gap-5 pt-2 sm:grid-cols-3">
        <SmallCard title={t("avgIncome")}>
          <p className="text-2xl font-semibold text-emerald-400">{money.format(avgIncome)}</p>
        </SmallCard>
        <SmallCard title={t("avgExpense")}>
          <p className="text-2xl font-semibold text-red-400">{money.format(avgExpense)}</p>
        </SmallCard>
        <SmallCard title={t("avgNet")}>
          <p className={`text-2xl font-semibold ${avgNet >= 0 ? "text-emerald-400" : "text-red-400"}`}>{money.format(avgNet)}</p>
        </SmallCard>
      </div>

      <p className="text-center text-xs font-medium text-neutral-500">{t("basedOn", { count: monthCount })}</p>

      <SectionCard icon={icons.chart} title={t("ledgerTitle")}>
        {entries.length === 0 ? (
          <p className="text-sm text-neutral-500">{t("empty")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <tbody className="divide-y divide-white/5">
                {entries
                  .slice()
                  .reverse()
                  .map((entry, index) => (
                    <tr key={index}>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-xs text-neutral-500">{dateFormat.format(new Date(entry.date))}</td>
                      <td className="py-2.5 pr-4 text-neutral-300">
                        {entry.label}
                        {entry.counterparty && <span className="block text-xs text-neutral-500">{entry.counterparty}</span>}
                        {entry.paidFromBalance && <span className="block text-xs text-neutral-500">{t("paidFromBalance")}</span>}
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-neutral-500">{categoryLabel(entry.category)}</td>
                      <td className="py-2.5 pr-4 text-xs">
                        {(entry.receiptUrl ?? entry.sourceUrl) && (
                          <a
                            href={entry.receiptUrl ?? entry.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-neutral-400 underline transition hover:text-neutral-200 active:opacity-70"
                          >
                            {t("receipt")}
                          </a>
                        )}
                      </td>
                      <td className={`whitespace-nowrap py-2.5 text-right font-medium ${entry.type === "income" ? "text-emerald-400" : "text-red-400"}`}>
                        {entry.type === "income" ? "+" : "-"}
                        {money.format(entry.amount)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </>
  );
}
