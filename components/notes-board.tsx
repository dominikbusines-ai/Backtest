"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Loader2, NotebookPen, Pencil, Trash2 } from "lucide-react";
import { z } from "zod";
import type { JournalNote } from "@/lib/note-schema";
import { Recorder, VoicePlayback } from "@/components/voice-note";
import { clipStore, splitVoice, transcriptHeading } from "@/lib/voice";
import { NoteSummary } from "@/components/note-summary";
import { NoteSearch } from "@/components/note-search";
import { noteImagesSchema, type NoteImage } from "@/lib/note-images";
import { NoteImages, SavedNoteImages, fetchNoteImages } from "@/components/note-images";

const storageKey = "edgelog:note-draft:v1";
const draftSchema = z.object({
  id: z.string().uuid(), title: z.string().max(120), content: z.string().max(10000),
  updated_at: z.string().datetime({ offset: true }).nullable(),
  images: noteImagesSchema.optional(), audio: z.boolean().optional(),
});
type Draft = z.infer<typeof draftSchema>;
const emptyDraft = (): Draft => ({ id: crypto.randomUUID(), title: "", content: "", updated_at: null, images: [] });
const dateLabel = (value: string) => new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
const orderNotes = (notes: JournalNote[]) => [...notes].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id));

export function NotesBoard() {
  const [notes, setNotes] = useState<JournalNote[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [storageError, setStorageError] = useState("");
  const [message, setMessage] = useState("");
  const [aiWarning, setAiWarning] = useState("");
  const [imageBusy, setUploading] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const uploading = imageBusy || voiceBusy;
  const voice = splitVoice(draft?.content ?? "");
  const originalVoice = draft?.updated_at ? notes.find(item => item.id === draft.id) : undefined;
  const needsText = Boolean(draft?.audio || (originalVoice && splitVoice(originalVoice.content).transcript)) && !voice.transcript;
  const [openNotes, setOpenNotes] = useState<Set<string>>(new Set());
  const draftRef = useRef<Draft | null>(null);
  const originalImages = useRef<Record<string, NoteImage[]>>({});
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let restored: Draft | null = null;
    let warning = "";
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const result = draftSchema.safeParse(JSON.parse(raw));
        if (result.success) restored = result.data;
        else warning = "Der gespeicherte Entwurf konnte nicht wiederhergestellt werden.";
      }
    } catch { warning = "Die lokale Entwurfssicherung ist nicht verfügbar. Bitte vor dem Verlassen speichern."; }
    const frame = requestAnimationFrame(() => { const next = restored ?? emptyDraft(); draftRef.current = next; setDraft(next); setStorageError(warning); });
    return () => cancelAnimationFrame(frame);
  }, []);

  const needsImages = !!draft?.updated_at && draft.images === undefined;
  useEffect(() => {
    const current = draftRef.current;
    if (!needsImages || !current?.updated_at) return;
    const controller = new AbortController();
    void fetchNoteImages(current.id, current.updated_at, controller.signal).then((images) => {
      const latest = draftRef.current;
      if (!controller.signal.aborted && latest?.id === current.id && latest.updated_at === current.updated_at) {
        originalImages.current[current.id] = images;
        const next = { ...latest, images }; draftRef.current = next; setDraft(next);
        try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { setStorageError("Der Entwurf kann auf diesem Gerät nicht gesichert werden."); }
      }
    }).catch(() => { if (!controller.signal.aborted) setError("Die Bilder des Entwurfs konnten nicht geladen werden. Bitte die Seite neu laden. Ihr Text bleibt erhalten."); });
    return () => controller.abort();
  }, [needsImages, draft?.id, draft?.updated_at]);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/notes", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Notizen konnten nicht geladen werden.");
        setNotes(orderNotes(data.notes));
      })
      .catch((reason) => { if (!controller.signal.aborted) setLoadError(reason instanceof Error ? reason.message : "Notizen konnten nicht geladen werden."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  // Reveal the exact note linked from a verified AI quotation after loading it.
  useEffect(() => {
    if (!/^#note-[a-f0-9-]{36}$/.test(window.location.hash)) return;
    const note = document.getElementById(window.location.hash.slice(1));
    if (note instanceof HTMLDetailsElement) {
      note.open = true;
      note.scrollIntoView({ block: "start" });
    }
  }, [notes]);

  // Store on input, so navigation immediately after typing cannot lose text.
  function keepDraft(next: Draft) {
    draftRef.current = next;
    setDraft(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); setStorageError(""); }
    catch { setStorageError("Der Entwurf kann auf diesem Gerät nicht gesichert werden. Bitte vor dem Verlassen speichern."); }
  }

  function resetDraft() {
    const next = emptyDraft(); draftRef.current = next; setDraft(next);
    try { localStorage.removeItem(storageKey); setStorageError(""); }
    catch { setStorageError("Der lokale Entwurf konnte nicht entfernt werden."); }
  }

  function hasChanges() {
    if (!draft) return false;
    const original = notes.find((note) => note.id === draft.id);
    return original ? original.title !== draft.title || original.content !== draft.content || JSON.stringify(draft.images ?? []) !== JSON.stringify(originalImages.current[draft.id] ?? null) : Boolean(draft.audio || draft.title || draft.content || draft.images?.length);
  }

  async function edit(note: JournalNote) {
    if (busy || uploading) return;
    if (draft?.id === note.id) { textareaRef.current?.focus(); return; }
    if (hasChanges() && !window.confirm("Ungespeicherten Entwurf verwerfen und diese Notiz bearbeiten?")) return;
    setBusy(true); setError("");
    try {
      const images = await fetchNoteImages(note.id, note.updated_at);
      originalImages.current[note.id] = images;
      if (draft?.audio && !draft.updated_at) void clipStore(draft.id, null).catch(() => {});
      keepDraft({ id: note.id, title: note.title, content: note.content, updated_at: note.updated_at, images });
      setMessage("");
      textareaRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Bilder konnten nicht geladen werden."); }
    finally { setBusy(false); }
  }

  function discard() {
    if (hasChanges() && !window.confirm("Diesen ungespeicherten Entwurf verwerfen?")) return;
    if (draft?.audio && !draft.updated_at) void clipStore(draft.id, null).catch(() => {});
    resetDraft(); setError(""); setMessage("");
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!draft?.content.trim() || needsText || busy || uploading || needsImages) return;
    setBusy(true); setError(""); setMessage(""); setAiWarning("");
    try {
      const response = await fetch("/api/notes", {
        method: draft.updated_at ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...draft, title: draft.title.trim() || (voice.transcript ? voice.transcript.split(/[.!?]/)[0].trim().split(/\s+/).slice(0,7).join(" ").slice(0,120) || "Sprachnotiz" : "") }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Die Notiz konnte nicht gespeichert werden.");
      const saved = data.note as JournalNote;
      setNotes((current) => orderNotes([saved, ...current.filter((note) => note.id !== saved.id)]));
      resetDraft(); setMessage("Notiz gespeichert."); setAiWarning(data.warning || "");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Speichern fehlgeschlagen. Ihr Entwurf bleibt erhalten."); }
    finally { setBusy(false); }
  }

  async function remove(note: JournalNote) {
    if (busy || uploading || !window.confirm(`Notiz „${note.title || "Ohne Titel"}“ endgültig löschen?`)) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/notes", {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: note.id, updated_at: note.updated_at }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Die Notiz konnte nicht gelöscht werden.");
      void clipStore(note.id, null).catch(() => {});
      setNotes((current) => current.filter((item) => item.id !== note.id));
      try { localStorage.removeItem(`edgelog:note-summary:v1:${note.id}`); } catch { /* Deleted notes are no longer rendered. */ }
      if (draft?.id === note.id) resetDraft();
      setMessage("Notiz gelöscht.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Löschen fehlgeschlagen."); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <NoteSearch notes={notes} loading={loading} />
      <form onSubmit={(event) => void save(event)} className="panel space-y-4 p-4 sm:p-6" aria-label="Notiz verfassen">
        <h2 className="flex items-center gap-2 font-semibold"><NotebookPen size={18} className="text-lime" aria-hidden="true" />{draft?.updated_at ? "Notiz bearbeiten" : "Gedanken festhalten"}</h2>
        <label className="block"><span className="label">Titel <span className="normal-case tracking-normal">· optional</span></span>
          <input className="field" maxLength={120} value={draft?.title ?? ""} disabled={!draft || busy || uploading}
            onChange={(event) => { if (draft) { keepDraft({ ...draft, title: event.target.value }); setMessage(""); } }} />
        </label>
        <div>
          <label htmlFor="note-content" className="label">Ihre Notiz</label>
          <NoteImages key={draft?.id} noteId={draft?.id} images={draft?.images ?? []} disabled={busy || voiceBusy || needsImages} onBusy={setUploading}
            tools={draft && !draft.updated_at && <Recorder id={draft.id} disabled={busy || imageBusy} hasText={!!voice.transcript} onBusy={setVoiceBusy}
              onClip={audio => { const current = draftRef.current; if (current) keepDraft({ ...current, audio }); }}
              onText={text => {
                const current = draftRef.current;
                if (!current) return false;
                const content = [current.content.trimEnd(), transcriptHeading + "\n" + text].filter(Boolean).join("\n\n");
                if (content.length > 10000) return false;
                keepDraft({ ...current, content }); return true;
              }} />}
            onChange={(update) => { const current = draftRef.current; if (current) keepDraft({ ...current, images: update(current.images ?? []) }); }}>
            <textarea id="note-content" ref={textareaRef} className="block min-h-0 w-full flex-1 resize-none rounded-t-[20px] bg-transparent px-4 pt-3 text-sm leading-7 text-zinc-100 outline-none" rows={5} maxLength={10000} required
              value={draft?.content ?? ""} disabled={!draft || busy || uploading}
              onChange={(event) => { if (draft) { keepDraft({ ...draft, content: event.target.value }); setMessage(""); } }} />
          </NoteImages>
          {needsText && draft?.updated_at && <p role="alert" className="text-xs text-amber-300">Bitte die Zeile „🎙 Transkript“ und den zugehörigen Text beibehalten.</p>}
          {draft?.audio && <p className="mt-2 text-xs text-zinc-400">Audio nur in diesem Browser · Text wird synchronisiert</p>}
          {needsImages && <p className="text-xs text-zinc-500">Bilder des Entwurfs werden geladen…</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={!draft?.content.trim() || needsText || busy || loading || uploading || needsImages} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-lime px-5 text-sm font-bold text-ink disabled:cursor-not-allowed disabled:opacity-50">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} {draft?.updated_at ? "Änderungen speichern" : "Notiz speichern"}
          </button>
          {draft && Boolean(draft.updated_at || draft.audio || draft.title || draft.content || draft.images?.length) && <button type="button" disabled={busy || uploading} onClick={discard} className="min-h-11 px-2 text-xs text-zinc-400 hover:text-white disabled:opacity-50">{draft.updated_at ? "Bearbeitung beenden" : "Entwurf verwerfen"}</button>}
        </div>
        {storageError && <p role="alert" className="text-xs leading-5 text-amber-400">{storageError}</p>}
      </form>

      {error && <p role="alert" className="panel border-rose-500/20 p-4 text-sm text-rose-400">{error}</p>}
      {message && <p role="status" className="text-sm text-lime">{message}</p>}
      {aiWarning && <p role="status" className="text-sm text-amber-400">{aiWarning}</p>}
      <section aria-labelledby="saved-notes-title" className="space-y-3">
        <div className="flex items-center justify-between gap-3"><h2 id="saved-notes-title" className="text-sm font-semibold">Gespeicherte Notizen</h2><span className="text-xs text-zinc-500">Neueste zuerst</span></div>
        {loading && <p role="status" className="flex items-center gap-2 py-6 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Notizen werden geladen…</p>}
        {loadError && <div role="alert" className="panel p-4 text-sm leading-6 text-amber-400"><p>{loadError}</p><button type="button" onClick={() => window.location.reload()} className="mt-2 min-h-11 text-xs underline">Erneut laden</button></div>}
        {!loading && !loadError && notes.length === 0 && <div className="panel px-5 py-10 text-center"><NotebookPen className="mx-auto mb-3 h-6 w-6 text-zinc-600" /><p className="text-sm text-zinc-400">Noch keine Notizen.</p><p className="mt-1 text-xs text-zinc-500">Halten Sie oben Ihren ersten Gedanken fest.</p></div>}
        {notes.map((note) => {
          const { body, transcript } = splitVoice(note.content);
          return <details key={note.id} id={`note-${note.id}`} onToggle={(event) => { const open = event.currentTarget.open; setOpenNotes((current) => { const next = new Set(current); if (open) next.add(note.id); else next.delete(note.id); return next; }); }} className={`panel group scroll-mt-24 ${draft?.id === note.id ? "border-lime/40" : ""}`}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-2xl p-3 focus-visible:outline-2 focus-visible:outline-lime sm:px-4 [&::-webkit-details-marker]:hidden">
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-sm font-semibold">{note.title || "Ohne Titel"}</h3>
              <p className="mt-1 truncate text-xs text-zinc-500">{body || transcript}</p>
              <p className="mt-1 text-[11px] text-zinc-600"><time dateTime={note.created_at}>{dateLabel(note.created_at)}</time>{note.updated_at !== note.created_at ? " · bearbeitet" : ""}</p>
            </div>
            <ChevronDown className="h-4 w-4 shrink-0 text-zinc-500 transition group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="border-t border-line px-4 pb-4 sm:px-5">
          {note.title && <p className="mt-3 whitespace-pre-wrap break-words text-base font-semibold">{note.title}</p>}
          <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7 text-zinc-300">{body}</p>
          {openNotes.has(note.id) && transcript && <VoicePlayback key={note.id} id={note.id} transcript={transcript} />}
          {openNotes.has(note.id) && <SavedNoteImages key={note.updated_at} id={note.id} version={note.updated_at} />}
          {!transcript && <NoteSummary key={`${note.id}:${note.updated_at}`} id={note.id} updatedAt={note.updated_at} disabled={busy} />}
          <div className="mt-4 flex flex-wrap gap-4 border-t border-line pt-2">
            <button type="button" disabled={busy || uploading || !draft} onClick={() => void edit(note)} className="inline-flex min-h-11 items-center gap-2 text-xs font-medium text-zinc-400 hover:text-lime disabled:opacity-50"><Pencil className="h-3.5 w-3.5" /> Bearbeiten</button>
            <button type="button" disabled={busy || uploading} onClick={() => void remove(note)} className="inline-flex min-h-11 items-center gap-2 text-xs text-zinc-500 hover:text-rose-400 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" /> Löschen</button>
          </div>
          </div>
        </details>; })}
      </section>
    </div>
  );
}
