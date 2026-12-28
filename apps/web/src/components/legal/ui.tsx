/**
 * GC-Stats - ui
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { ReactNode } from "react";
import {
  Ban,
  ChartColumn,
  CodeXml,
  Cookie,
  Database,
  Gavel,
  Globe,
  Heart,
  IdCard,
  Info,
  KeyRound,
  Layers,
  Link2,
  Mail,
  Scale,
  Server,
  Shield,
  Users,
} from "lucide-react";
import { DiscordIcon } from "@/components/icons/brand-icons";

export function LegalPageHeader({ title, lastUpdated }: { title: string; lastUpdated?: string }) {
  return (
    <header className="flex flex-col gap-3 pb-2 sm:flex-row sm:items-center sm:justify-between">
      <h1 className="text-3xl font-bold tracking-tight text-neutral-50 sm:text-4xl">{title}</h1>
      {lastUpdated && (
        <span className="w-fit rounded-full border border-neutral-700 bg-[var(--gcs-surface)] px-3 py-1 text-xs font-medium text-neutral-400">
          {lastUpdated}
        </span>
      )}
    </header>
  );
}

export function LegalIntro({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-neutral-700 bg-[var(--gcs-surface-2)] px-6 py-5 sm:px-10">
      <p className="max-w-4xl text-[15px] leading-relaxed text-neutral-300">{children}</p>
    </div>
  );
}

function SectionIcon({ children }: { children: ReactNode }) {
  return (
    <span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl border border-[#e4ae22]/30 bg-[#e4ae22]/10 text-[#e4ae22]">
      {children}
    </span>
  );
}

/** Section card: icon + title on the left, content on the right (stacked on mobile, or always with `stacked`). */
export function SectionCard({ icon, title, stacked, children }: { icon?: ReactNode; title: string; stacked?: boolean; children: ReactNode }) {
  return (
    <section
      className={`grid gap-5 rounded-2xl border border-neutral-700 bg-[var(--gcs-surface)] p-6 transition-colors hover:border-neutral-600 sm:p-8 ${stacked ? "grid-cols-[minmax(0,1fr)]" : "lg:grid-cols-[280px_1fr] lg:gap-10"}`}
    >
      <div className="flex items-start gap-3.5">
        {icon && <SectionIcon>{icon}</SectionIcon>}
        <h2 className="pt-2 text-lg font-semibold leading-tight tracking-tight text-neutral-50">{title}</h2>
      </div>
      <div className="min-w-0 space-y-4">{children}</div>
    </section>
  );
}

export function SectionText({ children }: { children: ReactNode }) {
  return <p className="max-w-4xl text-sm leading-7 text-neutral-400">{children}</p>;
}

export function SectionList({ items }: { items: ReactNode[] }) {
  return (
    <ul className="space-y-2">
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-3 rounded-lg bg-black/20 px-4 py-2.5 text-sm leading-relaxed text-neutral-300">
          <span className="mt-2 h-1.5 w-1.5 flex-none rounded-full bg-[#e4ae22]" />
          {item}
        </li>
      ))}
    </ul>
  );
}

export function Callout({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-[#e4ae22]/30 bg-[#e4ae22]/[0.06] px-4 py-3">
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#e4ae22"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="mt-0.5 flex-none"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v6M12 7.5h.01" />
      </svg>
      <p className="text-[13px] leading-relaxed text-neutral-300">{children}</p>
    </div>
  );
}

export function SmallCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-neutral-700 bg-[var(--gcs-surface-2)] p-5">
      <h3 className="mb-2 text-sm font-semibold tracking-tight text-neutral-50">{title}</h3>
      <div className="text-sm leading-relaxed text-neutral-400">{children}</div>
    </div>
  );
}

export function InfoBar({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-4 rounded-2xl border border-neutral-700 bg-[var(--gcs-surface-2)] p-5 sm:px-8">
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#e4ae22"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="mt-0.5 flex-none"
      >
        <path d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
      <p className="text-xs leading-relaxed text-neutral-400">{children}</p>
    </div>
  );
}

export const icons = {
  id: <IdCard size={17} strokeWidth={1.9} />,
  shield: <Shield size={17} strokeWidth={1.9} />,
  database: <Database size={17} strokeWidth={1.9} />,
  server: <Server size={17} strokeWidth={1.9} />,
  cookie: <Cookie size={17} strokeWidth={1.9} />,
  heart: <Heart size={17} strokeWidth={1.9} />,
  gavel: <Gavel size={17} strokeWidth={1.9} />,
  mail: <Mail size={17} strokeWidth={1.9} />,
  chart: <ChartColumn size={17} strokeWidth={1.9} />,
  link: <Link2 size={17} strokeWidth={1.9} />,
  layers: <Layers size={17} strokeWidth={1.9} />,
  info: <Info size={17} strokeWidth={1.9} />,
  key: <KeyRound size={17} strokeWidth={1.9} />,
  ban: <Ban size={17} strokeWidth={1.9} />,
  code: <CodeXml size={17} strokeWidth={1.9} />,
  globe: <Globe size={17} strokeWidth={1.9} />,
  users: <Users size={17} strokeWidth={1.9} />,
  scale: <Scale size={17} strokeWidth={1.9} />,
  discord: <DiscordIcon className="h-[17px] w-[17px]" />,
  github: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 .3a12 12 0 00-3.79 23.4c.6.1.82-.26.82-.58l-.01-2.04c-3.34.73-4.04-1.6-4.04-1.6-.55-1.4-1.34-1.77-1.34-1.77-1.09-.75.08-.73.08-.73 1.2.08 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.5 1-.11-.78.41-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.11-3.17 0 0 1-.33 3.3 1.23a11.5 11.5 0 016 0c2.28-1.56 3.29-1.23 3.29-1.23.65 1.65.24 2.87.12 3.17.77.84 1.23 1.91 1.23 3.22 0 4.61-2.8 5.62-5.48 5.92.42.36.81 1.1.81 2.22l-.01 3.29c0 .31.21.69.82.57A12 12 0 0012 .3z" />
    </svg>
  ),
};

export function ChannelCard({ icon, title, value, href }: { icon: ReactNode; title: string; value: string; href: string }) {
  return (
    <a
      href={href}
      target={href.startsWith("http") ? "_blank" : undefined}
      rel={href.startsWith("http") ? "noopener noreferrer" : undefined}
      className="group flex items-center gap-4 rounded-xl border border-neutral-700 bg-[var(--gcs-surface-2)] p-4 transition-all hover:border-[#e4ae22]/60 hover:bg-[#e4ae22]/[0.04] active:scale-[0.98]"
    >
      <span className="flex h-10 w-10 flex-none items-center justify-center rounded-lg border border-neutral-700 bg-black/20 text-[#e4ae22] transition-transform group-hover:scale-110">
        {icon}
      </span>
      <div className="min-w-0">
        <h4 className="text-sm font-semibold tracking-tight text-neutral-50">{title}</h4>
        <p className="truncate text-xs text-neutral-500">{value}</p>
      </div>
    </a>
  );
}
