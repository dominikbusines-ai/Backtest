"use client";
/* eslint-disable @next/next/no-img-element -- Original image dimensions align the SVG drawing layer. */

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MAX_IMAGE_MARK_POINTS, normalizedMarkPoint, noteImageSrc, type ImageMark, type NoteImage } from "@/lib/note-images";

export function NoteImageMarks({ marks }: { marks: ImageMark[] }) {
  const prefix = useId().replace(/:/g, "");
  return <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
    {marks.map((mark, i) => {
      const start = mark.points[0], end = mark.points[mark.points.length - 1];
      const style = { stroke: mark.color, strokeWidth: 3, fill: "none", vectorEffect: "non-scaling-stroke" as const, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
      if (mark.tool === "rectangle") return <rect key={i} x={Math.min(start.x, end.x) * 1000} y={Math.min(start.y, end.y) * 1000} width={Math.abs(start.x - end.x) * 1000} height={Math.abs(start.y - end.y) * 1000} {...style} />;
      if (mark.tool === "arrow") return <g key={i}><defs><marker id={`${prefix}-${i}`} markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto-start-reverse" markerUnits="strokeWidth"><path d="M 0 0 L 10 5 L 0 10 z" fill={mark.color} /></marker></defs><line x1={start.x * 1000} y1={start.y * 1000} x2={end.x * 1000} y2={end.y * 1000} markerEnd={`url(#${prefix}-${i})`} {...style} /></g>;
      return <polyline key={i} points={mark.points.map((point) => `${point.x * 1000},${point.y * 1000}`).join(" ")} {...style} />;
    })}
  </svg>;
}

export function NoteImageEditor({ image, onChange, onClose }: { image: NoteImage; onChange?: (marks: ImageMark[]) => void; onClose: () => void }) {
  const [tool, setTool] = useState<ImageMark["tool"]>("pen");
  const [color, setColor] = useState<ImageMark["color"]>("#ff3838");
  const [drawing, setDrawing] = useState<ImageMark | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const pending = useRef<ImageMark | null>(null);
  const pointer = useRef<number | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const remainingPoints = MAX_IMAGE_MARK_POINTS - image.marks.reduce((count, mark) => count + mark.points.length, 0);
  useEffect(() => {
    const previousFocus = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => { document.body.style.overflow = overflow; if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus(); };
  }, []);
  function move(event: React.PointerEvent<HTMLDivElement>) {
    if (pointer.current !== event.pointerId || !pending.current) return;
    const next = normalizedMarkPoint(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect());
    const mark = pending.current;
    const points = mark.tool === "pen" ? [...mark.points, next].slice(0, Math.min(2000, remainingPoints)) : [mark.points[0], next];
    pending.current = { ...mark, points }; setDrawing(pending.current);
  }
  return createPortal(<div ref={dialog} role="dialog" aria-modal="true" aria-label={onChange ? "Bild markieren" : "Notizbild ansehen"} className="fixed inset-0 z-[100] flex flex-col bg-ink px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6" onKeyDown={(event) => {
    if (event.key === "Escape") { event.preventDefault(); onClose(); }
    if (event.key === "Tab") {
      const buttons = Array.from(dialog.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  }}>
    <div className="flex shrink-0 items-center justify-between gap-3"><h2 className="min-w-0 truncate text-sm font-semibold">{onChange ? "Bild markieren" : image.name}</h2><button type="button" className="min-h-11 rounded-lg border border-line px-4 text-sm text-lime" onClick={onClose}>{onChange ? "Fertig" : "Schließen"}</button></div>
    {onChange && <div className="flex shrink-0 flex-wrap items-center gap-2 py-2">
      {([["pen", "Stift"], ["arrow", "Pfeil"], ["rectangle", "Rechteck"]] as const).map(([value, name]) => <button key={value} type="button" aria-pressed={tool === value} onClick={() => setTool(value)} className={`min-h-11 rounded-lg border px-3 text-xs ${tool === value ? "border-lime text-lime" : "border-line text-zinc-400"}`}>{name}</button>)}
      {([["#ff3838", "Rot"], ["#ffe600", "Gelb"], ["#baff46", "Grün"]] as const).map(([value, name]) => <button key={value} type="button" aria-label={name} aria-pressed={color === value} onClick={() => setColor(value)} className={`flex h-11 w-11 items-center justify-center rounded-lg border ${color === value ? "border-white" : "border-line"}`}><span className="h-5 w-5 rounded-full" style={{ backgroundColor: value }} /></button>)}
      <button type="button" disabled={!image.marks.length} onClick={() => onChange(image.marks.slice(0, -1))} className="min-h-11 px-3 text-xs text-zinc-300 disabled:opacity-40">Rückgängig</button>
      <button type="button" disabled={!image.marks.length} onClick={() => { if (window.confirm("Alle Markierungen dieses Bildes entfernen?")) onChange([]); }} className="min-h-11 px-3 text-xs text-zinc-400 disabled:opacity-40">Alle entfernen</button>
    </div>}
    <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto py-3">
      <div className={`relative w-fit max-w-full select-none ${onChange ? "touch-none cursor-crosshair" : ""}`} onPointerDown={(event) => {
        if (!onChange || !loaded || !event.isPrimary || event.button !== 0 || image.marks.length >= 100 || remainingPoints < 2 || pointer.current !== null) return;
        event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); pointer.current = event.pointerId;
        const point = normalizedMarkPoint(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect());
        pending.current = { tool, color, points: [point, point] }; setDrawing(pending.current);
      }} onPointerMove={move} onPointerUp={(event) => {
        if (pointer.current !== event.pointerId) return;
        move(event);
        if (pending.current) onChange?.([...image.marks, pending.current]);
        pointer.current = null; pending.current = null; setDrawing(null);
      }} onPointerCancel={() => { pointer.current = null; pending.current = null; setDrawing(null); }}>
        <img src={noteImageSrc(image.path)} alt={image.name || "Notizbild"} draggable={false} onLoad={() => setLoaded(true)} onError={() => setLoadError(true)} className="block max-h-[60dvh] w-auto max-w-full" />
        <NoteImageMarks marks={drawing ? [...image.marks, drawing] : image.marks} />
      </div>
    </div>
    {loadError && <p role="alert" className="py-2 text-sm text-amber-300">Bild nicht erreichbar. Bitte schließen und erneut öffnen.</p>}
    {onChange && <p className="shrink-0 py-2 text-xs text-zinc-500">Mit Finger oder Maus zeichnen. Anschließend die Notiz speichern.{(image.marks.length >= 100 || remainingPoints < 2) && " Markierungslimit erreicht – bitte eine Markierung entfernen."}</p>}
  </div>, document.body);
}
