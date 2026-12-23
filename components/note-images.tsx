"use client";
/* eslint-disable @next/next/no-img-element -- Private note image previews use a renewing signed-URL redirect. */

import { ImagePlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MAX_IMAGE_BYTES, MAX_NOTE_IMAGES, noteImageSchema, noteImagesSchema, noteImageSrc, type NoteImage } from "@/lib/note-images";
import { NoteImageEditor, NoteImageMarks } from "@/components/note-image-editor";

async function shrinkImage(file: File): Promise<Blob> {
  if (file.size > 30 * 1024 * 1024) throw new Error("Das Originalbild ist zu groß (maximal 30 MB).");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error("Das Bildformat konnte nicht geöffnet werden. Bitte JPG, PNG oder WebP verwenden."); });
    const scale = Math.min(1, 2000 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Bildverarbeitung ist in diesem Browser nicht verfügbar.");
    context.fillStyle = "#ffffff"; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    if (!blob || blob.size > MAX_IMAGE_BYTES) throw new Error("Das Bild ist nach Verkleinerung noch zu groß. Bitte einen kleineren Ausschnitt verwenden.");
    return blob;
  } finally { URL.revokeObjectURL(url); }
}

export function NoteImages({ children, tools, images, noteId, disabled = false, onChange, onBusy }: { children?: React.ReactNode; tools?: React.ReactNode; images: NoteImage[]; noteId?: string; disabled?: boolean; onChange?: (update: (images: NoteImage[]) => NoteImage[]) => void; onBusy?: (busy: boolean) => void }) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const upload = useRef<AbortController | null>(null);
  useEffect(() => () => upload.current?.abort(), []);
  async function add(files: File[]) {
    if (!onChange || !noteId || disabled || upload.current || !files.length) return;
    if (files.length + images.length > MAX_NOTE_IMAGES) { setError(`Pro Notiz sind höchstens ${MAX_NOTE_IMAGES} Bilder möglich.`); return; }
    const controller = new AbortController(); upload.current = controller;
    setUploading(true); onBusy?.(true); setError("");
    try {
      for (const file of files) {
        const blob = await shrinkImage(file);
        if (controller.signal.aborted) return;
        const form = new FormData(); form.set("note_id", noteId); form.set("file", blob, file.name.replace(/\.[^.]*$/, "") + ".jpg");
        const response = await fetch("/api/notes/images", { method: "POST", body: form, signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Bild konnte nicht hochgeladen werden.");
        const image = noteImageSchema.parse(data.image);
        if (!controller.signal.aborted) onChange((current) => [...current, image]);
      }
    } catch (reason) { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Bild-Upload fehlgeschlagen."); }
    finally { upload.current = null; setUploading(false); onBusy?.(false); }
  }
  const active = images.find((image) => image.id === activeId);
  return <div className="space-y-3" onPaste={(event) => {
    if (!onChange) return;
    const files = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith("image/"));
    if (files.length) { event.preventDefault(); void add(files); }
  }}>
    {children && <div className="flex h-56 min-h-40 resize-y flex-col overflow-hidden rounded-[20px] border border-line bg-[#04060a]/35 transition focus-within:border-lime/40 focus-within:ring-[3px] focus-within:ring-lime/10">
      {children}
      <div className="flex shrink-0 items-center gap-2 pb-1 pl-1.5 pr-5">
        <label title="Bilder hinzufügen" className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-lime transition hover:bg-white/5 focus-within:ring-1 focus-within:ring-lime has-[:disabled]:cursor-default has-[:disabled]:opacity-40">
          <ImagePlus size={20} aria-hidden="true" />
          <input type="file" aria-label="Bilder hinzufügen" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple
            disabled={!noteId || disabled || uploading || images.length >= MAX_NOTE_IMAGES} className="sr-only"
            onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ""; void add(files); }} />
        </label>
        {tools}
        {uploading && <p role="status" className="text-xs text-lime">Bilder werden hochgeladen…</p>}
      </div>
    </div>}
    {error && <p role="alert" className="text-sm text-amber-300">{error}</p>}
    {images.length > 0 && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{images.map((image) => <div key={image.id} className="min-w-0 rounded-xl border border-line p-2">
      <button type="button" disabled={disabled || uploading} onClick={() => setActiveId(image.id)} className="block w-full text-left disabled:opacity-50" aria-label={`${image.name}: ${onChange ? "Markieren" : "Groß ansehen"}`}><div className="relative"><img src={noteImageSrc(image.path)} alt={image.name || "Notizbild"} loading="lazy" className="block h-auto w-full rounded-lg" /><NoteImageMarks marks={image.marks} /></div><span className="mt-2 block truncate text-xs text-lime">{onChange ? "Groß ansehen / markieren" : "Groß ansehen"}</span></button>
      {onChange && <button type="button" disabled={disabled || uploading} onClick={() => onChange((current) => current.filter((item) => item.id !== image.id))} className="mt-1 min-h-11 text-xs text-zinc-400 disabled:opacity-50">Bild entfernen</button>}
    </div>)}</div>}
    {active && <NoteImageEditor image={active} onClose={() => setActiveId(null)} onChange={onChange ? (marks) => onChange((current) => current.map((image) => image.id === active.id ? { ...image, marks } : image)) : undefined} />}
  </div>;
}

export async function fetchNoteImages(id: string, version: string, signal?: AbortSignal) {
  const response = await fetch(`/api/notes/images?note_id=${encodeURIComponent(id)}&version=${encodeURIComponent(version)}`, { cache: "no-store", signal });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Bilder konnten nicht geladen werden.");
  return noteImagesSchema.parse(data.images);
}

export function SavedNoteImages({ id, version }: { id: string; version: string }) {
  const [images, setImages] = useState<NoteImage[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void fetchNoteImages(id, version, controller.signal).then((images) => { if (!controller.signal.aborted) { setImages(images); setError(""); } }).catch((reason) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Bilder nicht erreichbar."); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, version, retry]);
  return <div className="mt-3">{loading && <p className="text-xs text-zinc-500">Bilder werden geladen…</p>}{error && <p role="alert" className="text-xs text-amber-300">{error} <button type="button" onClick={() => setRetry((value) => value + 1)} className="min-h-11 underline">Erneut laden</button></p>}<NoteImages images={images} /></div>;
}
