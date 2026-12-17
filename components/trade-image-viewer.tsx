"use client";
/* eslint-disable @next/next/no-img-element -- Private Screenshots werden über kurzlebige signierte URLs geladen. */

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Maximize2, X } from "lucide-react";

type ChartProps = { src: string; alt: string; className?: string; lazy?: boolean; onLoad?: () => void; onFailure?: () => void };

export function ChartImage(props: ChartProps) {
  return <RetryChart key={props.src} {...props} />;
}

function RetryChart({ src, alt, className, lazy, onLoad, onFailure }: ChartProps) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  if (failed) return onFailure ? null : <span className="text-xs text-amber-300" role="status">Bild nicht geladen</span>;
  const url = attempt && src.startsWith("/api/trades/images?") ? `${src}&retry=${attempt}` : src;
  return <img src={url} alt={alt} loading={lazy ? "lazy" : "eager"} decoding="async" draggable={false} className={className} onLoad={onLoad} onError={() => {
    if (attempt < 2 && src.startsWith("/api/trades/images?")) {
      timer.current = window.setTimeout(() => setAttempt(attempt + 1), attempt ? 1500 : 400);
    } else { setFailed(true); onFailure?.(); }
  }} />;
}

export function TradeImageViewer({ src, alt, compact = false }: { src: string; alt: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
      if (event.key === "Tab") { event.preventDefault(); closeButtonRef.current?.focus(); }
    };
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", closeOnEscape);
    closeButtonRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [open]);

  return <>
    {compact ? <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/15 bg-ink/90 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800" aria-label={`${alt} groß ansehen`}><Maximize2 className="h-4 w-4" /> Groß ansehen</button> : <button type="button" onClick={() => setOpen(true)} className="group relative block min-h-52 w-full cursor-zoom-in overflow-hidden text-left sm:min-h-72" aria-label={`${alt} groß ansehen`}>
      <ChartImage src={src} alt={alt} className="min-h-52 w-full object-contain transition duration-200 group-hover:scale-[1.01] sm:min-h-72" />
      <span className="absolute bottom-3 right-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/10 bg-ink/85 px-3 py-2 text-xs font-semibold text-zinc-200 shadow-lg backdrop-blur-md">
        <Maximize2 className="h-4 w-4" /> Groß ansehen
      </span>
    </button>}

    {open && createPortal(<div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:p-6" role="dialog" aria-modal="true" aria-label={`${alt} – große Ansicht`} onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <ChartImage src={src} alt={alt} className="max-h-[calc(100dvh-1.5rem)] max-w-full object-contain sm:max-h-[calc(100dvh-3rem)]" />
      <button ref={closeButtonRef} type="button" onClick={() => setOpen(false)} className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/15 bg-ink/90 px-3 py-2 text-xs font-semibold text-white shadow-lg backdrop-blur-md sm:right-6 sm:top-6" aria-label="Große Bildansicht schließen">
        <X className="h-4 w-4" /> Schließen
      </button>
    </div>, document.body)}
  </>;
}
