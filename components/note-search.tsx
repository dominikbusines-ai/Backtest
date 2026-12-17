"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Loader2, Sparkles, X } from "lucide-react";
import { literalHits, type NoteHit } from "@/lib/note-search";
import type { JournalNote } from "@/lib/note-schema";

export function NoteSearch({ notes, loading }: { notes: JournalNote[]; loading: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ notes: JournalNote[]; hits: NoteHit[] } | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const term = query.trim();
  const semantic = result?.notes === notes ? result.hits : null;
  const exact = open && term ? literalHits(notes, term) : [];
  const hits = [...(semantic ?? []), ...exact.filter((hit) => !semantic?.some((item) => item.id === hit.id))];
  const byId = new Map(notes.map((note) => [note.id, note]));

  function cancel() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
  }
  function close() {
    cancel();
    setOpen(false);
    toggle.current?.focus();
  }
  async function search() {
    if (!term || request.current || semantic || !notes.length) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/notes/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: term }), signal: controller.signal });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok || !Array.isArray(data.hits)) throw new Error();
      if (data.hits.some((hit: NoteHit) => byId.get(hit.id)?.updated_at !== hit.version)) {
        setError("Ihre Notizen haben sich geändert. Bitte die Seite neu laden."); return;
      }
      setResult({ notes, hits: data.hits });
    } catch {
      if (!controller.signal.aborted) setError("KI-Suche gerade nicht verfügbar. Die wörtliche Suche funktioniert weiterhin.");
    } finally {
      if (request.current === controller) { request.current = null; setBusy(false); }
    }
  }
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function outside(event: Event) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) {
        cancel();
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);

  return <div ref={container} onKeyDown={(event) => { if (open && event.key === "Escape") close(); }}>
    <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-lime">Startseite</p>
    <div className="relative mt-1 flex h-11 items-center justify-between">
      <h1 className={`text-2xl font-bold tracking-tight sm:text-3xl ${open ? "invisible sm:visible" : ""}`}>Meine Notizen</h1>
      <div className={`absolute right-0 flex h-11 max-w-full items-center overflow-hidden rounded-full bg-white/[0.06] shadow-sm ring-1 ring-inset ring-white/10 backdrop-blur-xl transition-[width,box-shadow,background-color] duration-300 ease-out focus-within:ring-white/25 motion-reduce:transition-none ${open ? "w-[300px]" : "w-11 hover:bg-white/10"}`}>
        <form id="note-search" role="search" inert={!open}
          className={`flex min-w-0 flex-1 items-center transition-opacity duration-150 motion-reduce:transition-none ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
          onSubmit={(event) => { event.preventDefault(); void search(); }}>
          <input ref={input} type="text" enterKeyHint="search" aria-label="Gespeicherte Notizen durchsuchen" aria-describedby={term ? "search-cost" : undefined}
            className="min-w-0 flex-1 bg-transparent pl-4 text-base outline-none placeholder:text-zinc-400 sm:text-sm"
            maxLength={400} placeholder="KI-Suche in Notizen" value={query}
            onChange={(event) => { cancel(); setQuery(event.target.value); setError(""); setResult(null); }} />
          <button type="submit" aria-label="KI-Suche starten" title="KI-Suche starten" disabled={!term || busy || loading || !notes.length || !!semantic}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lime transition-colors hover:text-white disabled:text-zinc-500">
            {busy ? <Loader2 size={17} className="animate-spin" /> : <ArrowRight size={18} />}
          </button>
        </form>
        <button ref={toggle} type="button" aria-expanded={open} aria-controls="note-search" aria-label={open ? "Suche schließen" : "Notizen mit KI durchsuchen"} title={open ? "Suche schließen" : "KI-Suche"}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors ${open ? "text-zinc-400 hover:text-white" : "text-lime"}`}
          onClick={() => { if (open) close(); else { setOpen(true); requestAnimationFrame(() => input.current?.focus()); } }}>
          {open ? <X size={17} /> : <Sparkles size={19} />}
        </button>
      </div>
      {open && term && <div className="absolute right-0 top-full z-20 mt-2 max-h-[50dvh] w-96 max-w-full overflow-y-auto rounded-xl border border-line bg-panel/95 p-3 shadow-xl backdrop-blur-xl">
        <p id="search-cost" className="text-xs leading-5 text-zinc-400">Tippen ist kostenlos. Enter oder → sendet Ihre Frage und Notiztexte samt Titeln an Anthropic und nutzt API-Guthaben.</p>
        {error && <p role="alert" className="mt-2 text-xs text-amber-300">{error}</p>}
        {term && <p role="status" className="mt-3 text-xs text-zinc-400">{loading ? "Notizen werden geladen…" : busy ? "Die KI sucht nach passenden Stellen…" : semantic ? hits.length ? `${hits.length} Treffer · ${semantic.length} von der KI ausgewählt` : "Keine passende Notiz gefunden." : exact.length ? `${exact.length} wörtliche Treffer` : "Keine wörtlichen Treffer."}</p>}
        {hits.length > 0 && <div className="mt-2 divide-y divide-line">
          {hits.map((hit) => <button key={hit.id} type="button" className="block min-h-11 w-full rounded-md px-2 py-3 text-left hover:bg-white/5" onClick={() => {
            const note = document.getElementById(`note-${hit.id}`);
            if (note instanceof HTMLDetailsElement) {
              close();
              note.open = true;
              note.querySelector("summary")?.focus({ preventScroll: true });
              note.scrollIntoView({ block: "start" });
            }
          }}>
            <span className="block truncate text-sm font-semibold text-lime">{byId.get(hit.id)?.title || "Ohne Titel"}</span>
            <span className="mt-1 block break-words text-xs leading-5 text-zinc-300">{hit.excerpt}</span>
          </button>)}
        </div>}
      </div>}
    </div>
    <p className="mt-1 text-sm text-zinc-500">Platz für Einfälle, Erkenntnisse und alles, was Sie festhalten möchten.</p>
  </div>;
}
