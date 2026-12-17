"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { galleryIndex, swipeStep } from "@/lib/trade-gallery";
import { ChartImage } from "@/components/trade-image-viewer";

export type GalleryImage = { id: string; src: string; alt: string; caption?: string; href?: string };

function GalleryPicture({ image }: { image: GalleryImage }) {
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  return <>
    {loading && !failed && <p role="status" className="absolute text-sm text-zinc-400">Bild wird geladen…</p>}
    {failed ? <div role="alert" className="p-5 text-center text-sm text-amber-300">Bild konnte nicht geladen werden.<button className="mx-auto block min-h-11 text-lime" type="button" onClick={() => { setFailed(false); setLoading(true); }}>Erneut laden</button></div> : <ChartImage src={image.src} alt={image.alt} onLoad={() => setLoading(false)} onFailure={() => { setFailed(true); setLoading(false); }} className={`h-full w-full object-contain ${loading ? "invisible" : ""}`} />}
  </>;
}

export function ImageGalleryDialog({ images, initialIndex = 0, onClose }: { images: GalleryImage[]; initialIndex?: number; onClose: () => void }) {
  const [index, setIndex] = useState(() => galleryIndex(initialIndex, 0, images.length));
  const current = galleryIndex(index, 0, images.length);
  const image = images[current];
  const dialog = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const move = (step: number) => setIndex((value) => galleryIndex(value, step, images.length));
  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButton.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);
  // Warm only the neighbours instead of downloading the whole collection.
  useEffect(() => {
    for (const neighbour of [images[current - 1], images[current + 1]]) {
      if (neighbour) { const preview = new Image(); preview.src = neighbour.src; }
    }
  }, [current, images]);
  if (!image) return null;
  return createPortal(<div ref={dialog} role="dialog" aria-modal="true" aria-label="Bilder in Großansicht" className="fixed inset-0 z-[100] flex flex-col bg-black/95 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-5" onKeyDown={(event) => {
    if (event.key === "Escape") { event.preventDefault(); onClose(); }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); move(event.key === "ArrowLeft" ? -1 : 1); }
    if (event.key === "Tab") {
      const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>("button:not(:disabled), a[href]") ?? []);
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  }}>
    <header className="flex shrink-0 items-center justify-between gap-2 pb-2">
      <div className="min-w-0" aria-live="polite" aria-atomic="true"><p className="text-xs font-semibold text-lime">Bild {current + 1} von {images.length}</p><p className="truncate text-xs text-zinc-300 sm:text-sm">{image.caption || image.alt}</p></div>
      <button ref={closeButton} type="button" onClick={onClose} aria-label="Große Bildansicht schließen" className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-white/15 px-3 text-xs text-white"><X className="h-4 w-4" /><span className="hidden sm:inline">Schließen</span></button>
    </header>
    <div className="relative flex min-h-0 flex-1 touch-pan-y items-center justify-center" onTouchStart={(event) => { touch.current = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null; }} onTouchCancel={() => { touch.current = null; }} onTouchEnd={(event) => {
      const start = touch.current; touch.current = null;
      if (!start || event.touches.length || !event.changedTouches.length) return;
      const step = swipeStep(event.changedTouches[0].clientX - start.x, event.changedTouches[0].clientY - start.y);
      if (step) move(step);
    }}><GalleryPicture key={`${image.id}:${image.src}`} image={image} /></div>
    <footer className="flex shrink-0 flex-wrap items-center justify-center gap-3 pt-2">
      {images.length > 1 && <button type="button" onClick={() => move(-1)} aria-disabled={current === 0} className="flex min-h-11 items-center gap-1 rounded-lg border border-white/15 px-3 text-sm text-white aria-disabled:opacity-30" aria-label="Vorheriges Bild"><ChevronLeft className="h-5 w-5" /> Zurück</button>}
      {image.href && <Link href={image.href} className="flex min-h-11 items-center px-2 text-xs text-lime">Eintrag öffnen</Link>}
      {images.length > 1 && <button type="button" onClick={() => move(1)} aria-disabled={current === images.length - 1} className="flex min-h-11 items-center gap-1 rounded-lg border border-white/15 px-3 text-sm text-white aria-disabled:opacity-30" aria-label="Nächstes Bild">Weiter <ChevronRight className="h-5 w-5" /></button>}
    </footer>
  </div>, document.body);
}
