"use client";

import Link from "next/link";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { EvidenceReturnLink } from "@/components/evidence-return-link";
import { BarChart3, ClipboardPlus, NotebookPen, ListChecks, Table2 } from "lucide-react";

const nav = [
  { href: "/", label: "Trade", icon: ClipboardPlus },
  { href: "/trades", label: "Journal", icon: Table2 },
  { href: "/notizen", label: "Notizen", icon: NotebookPen },
  { href: "/analyse", label: "Analyse", icon: BarChart3 },
  { href: "/fehlermuster", label: "Fehlermuster", icon: ListChecks },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 bg-gradient-to-b from-ink/95 to-transparent pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between px-4 sm:h-20 sm:px-5 md:grid md:grid-cols-[1fr_auto_1fr] lg:px-8">
          <Link href="/" className="flex min-h-11 items-center gap-2.5 justify-self-start" aria-label="EdgeLog Startseite">
            <span className="flex h-8 w-8 items-center justify-center rounded-[11px] bg-lime text-sm font-black text-ink">E</span>
            <span className="text-base font-bold tracking-tight">EDGE<span className="text-lime">LOG</span></span>
          </Link>
          <nav className="glass-nav hidden items-center gap-0.5 sm:flex" aria-label="Hauptnavigation">
            {nav.map(({ href, label, icon: Icon }) => {
              const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
              return (
                <Link key={href} href={href} aria-current={active ? "page" : undefined} className={`flex min-h-11 items-center gap-2 rounded-lg px-2 py-2 text-xs font-medium transition lg:px-4 ${active ? "text-lime" : "text-zinc-500 hover:text-zinc-200"}`}>
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </header>
      <Suspense fallback={null}><EvidenceReturnLink /></Suspense>
      <main className="app-main mx-auto max-w-[1440px] px-4 py-6 sm:px-5 sm:pt-5 sm:pb-10 lg:px-8">{children}</main>
      <nav className="mobile-nav fixed inset-x-2 z-50 sm:hidden" aria-label="Mobile Hauptnavigation">
        <div className="glass-nav mx-auto grid max-w-md grid-cols-5">
          {nav.map(({ href, label, icon: Icon }) => {
            const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
            return <Link key={href} href={href} aria-label={label} aria-current={active ? "page" : undefined} className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-0 text-[10px] font-semibold transition ${active ? "text-lime" : "text-zinc-500"}`}><Icon className="h-5 w-5" /><span>{label}</span></Link>;
          })}
        </div>
      </nav>
    </div>
  );
}
