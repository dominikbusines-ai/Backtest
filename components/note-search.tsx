"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Search, Sparkles, X } from "lucide-react";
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
  return <div onKeyDown={(event) => { if (open && event.key === "Escape") close(); }}>
    <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-lime">Startseite</p>
    <div className="mt-1 flex items-center justify-between gap-2">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Meine Notizen</h1>
      <button ref={toggle} type="button" aria-expanded={open} aria-controls="note-search" aria-label={open ? "Suche schließen" : "Notizen mit KI durchsuchen"} title={open ? "Suche schließen" : "KI-Suche"}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-white/[0.025] text-lime transition hover:border-lime/50"
        onClick={() => { if (open) close(); else { setOpen(true); requestAnimationFrame(() => input.current?.focus()); } }}>
        {open ? <X size={19} /> : <Search size={19} />}
      </button>
    </div>
    <p className="mt-1 text-sm text-zinc-500">Platz für Einfälle, Erkenntnisse und alles, was Sie festhalten möchten.</p>
    <div id="note-search" hidden={!open} className="panel mt-4 p-3 sm:p-4">
      <form role="search" className="flex min-w-0 gap-2" onSubmit={(event) => { event.preventDefault(); void search(); }}>
        <input ref={input} type="search" aria-label="Gespeicherte Notizen durchsuchen" className="field min-w-0 flex-1" maxLength={400} placeholder="Wann bin ich zu früh eingestiegen?" value={query}
          onChange={(event) => { cancel(); setQuery(event.target.value); setError(""); setResult(null); }} />
        <button type="submit" disabled={!term || busy || loading || !notes.length || !!semantic} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg bg-lime px-3 text-xs font-bold text-ink disabled:opacity-50">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} KI-Suche
        </button>
      </form>
      <p className="mt-2 text-xs leading-5 text-zinc-500">Beim Tippen suchen Sie kostenlos nach Wörtern. Die KI-Suche sendet Ihre Frage und gespeicherte Notiztexte samt Titeln an Anthropic und nutzt API-Guthaben.</p>
      {error && <p role="alert" className="mt-2 text-xs text-amber-300">{error}</p>}
      {term && <p role="status" className="mt-3 text-xs text-zinc-400">{loading ? "Notizen werden geladen…" : busy ? "Die KI sucht nach passenden Stellen…" : semantic ? hits.length ? `${hits.length} Treffer · ${semantic.length} von der KI ausgewählt` : "Keine passende Notiz gefunden." : exact.length ? `${exact.length} wörtliche Treffer` : "Keine wörtlichen Treffer."}</p>}
      {hits.length > 0 && <div className="mt-2 max-h-[42dvh] divide-y divide-line overflow-y-auto">
        {hits.map((hit) => <button key={hit.id} type="button" className="block min-h-11 w-full rounded-md px-2 py-3 text-left hover:bg-white/5" onClick={() => {
          const note = document.getElementById(`note-${hit.id}`);
          if (note instanceof HTMLDetailsElement) {
            note.open = true;
            note.querySelector("summary")?.focus({ preventScroll: true });
            note.scrollIntoView({ block: "start" });
          }
        }}>
          <span className="block truncate text-sm font-semibold text-lime">{byId.get(hit.id)?.title || "Ohne Titel"}</span>
          <span className="mt-1 block break-words text-xs leading-5 text-zinc-300">{hit.excerpt}</span>
        </button>)}
      </div>}
    </div>
  </div>;
}
