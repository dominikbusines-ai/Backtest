import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSupabase } from "@/lib/supabase-server";
import { ensureNoteImageStore, noteImageBucket, readNoteImages } from "@/lib/note-image-store";
import { imageMime, MAX_IMAGE_BYTES, noteImagePathSchema } from "@/lib/note-images";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const noteId = z.string().uuid().parse(form.get("note_id"));
    const file = form.get("file");
    if (!(file instanceof File) || !file.size || file.size > MAX_IMAGE_BYTES) return NextResponse.json({ error: "Bitte ein Bild mit höchstens 3 MB nach Verkleinerung auswählen." }, { status: 400 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = imageMime(bytes);
    if (!mime) return NextResponse.json({ error: "Bitte ein JPG-, PNG- oder WebP-Bild verwenden." }, { status: 400 });
    await ensureNoteImageStore();
    const id = crypto.randomUUID();
    const path = `${noteId}/${id}.${mime.extension}`;
    const { error } = await requireSupabase().storage.from(noteImageBucket).upload(path, bytes, { contentType: mime.type, upsert: false });
    if (error) throw error;
    return NextResponse.json({ image: { id, path, name: file.name.slice(0, 160), marks: [] } }, { status: 201 });
  } catch { return NextResponse.json({ error: "Das Bild konnte nicht hochgeladen werden. Ihre Notiz bleibt erhalten." }, { status: 503 }); }
}

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  try {
    if (query.has("path")) {
      const path = noteImagePathSchema.safeParse(query.get("path"));
      if (!path.success) return NextResponse.json({ error: "Ungültiges Bild." }, { status: 400 });
      const { data, error } = await requireSupabase().storage.from(noteImageBucket).createSignedUrl(path.data, 3600);
      if (error || !data?.signedUrl) throw error;
      return NextResponse.redirect(data.signedUrl, { status: 307, headers: { "Cache-Control": "private, no-store" } });
    }
    const id = z.string().uuid().parse(query.get("note_id"));
    const version = z.string().datetime({ offset: true }).parse(query.get("version"));
    const { data, error } = await requireSupabase().from("journal_notes").select("id").eq("id", id).eq("updated_at", version).maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Die Notiz wurde geändert oder gelöscht. Bitte neu laden." }, { status: 409 });
    return NextResponse.json({ images: await readNoteImages(id, version) }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Die Bilder konnten nicht geladen werden. Bitte erneut versuchen." }, { status: 503 }); }
}
