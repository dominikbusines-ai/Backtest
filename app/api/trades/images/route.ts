import { z } from "zod";
import { requireSupabase, signScreenshot } from "@/lib/supabase-server";
import { imageMime } from "@/lib/note-images";
import { isChartPath } from "@/lib/trade-screenshot";

export const dynamic = "force-dynamic";
const noCache = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("path");
  if (!isChartPath(path)) return new Response(null, { status: 400, headers: noCache });
  try {
    const url = await signScreenshot(path);
    if (url) return new Response(null, { status: 307, headers: { ...noCache, Location: url } });
  } catch { /* A temporary storage outage must not remove the image from the gallery. */ }
  return new Response(null, { status: 503, headers: noCache });
}

export async function POST(request: Request) {
  try {
    const body = await request.formData();
    const file = body.get("image");
    const id = body.get("trade_id");
    if (id !== null && !z.string().uuid().safeParse(id).success) return Response.json({ error: "Ungültiger Trade." }, { status: 400 });
    if (!(file instanceof File) || !file.size || file.size > 4 * 1024 * 1024) {
      return Response.json({ error: "Bitte ein Bild mit höchstens 4 MB nach Verkleinerung auswählen." }, { status: 400 });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = imageMime(bytes);
    if (!mime || mime.type !== file.type) return Response.json({ error: "Bitte PNG, JPG oder WebP verwenden." }, { status: 400 });
    const db = requireSupabase();
    const path = `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${mime.extension}`;
    const bucket = db.storage.from("trade-screenshots");
    const { error } = await bucket.upload(path, bytes, { contentType: mime.type, upsert: false });
    if (error) throw error;
    if (id !== null) {
      // Attach only to an empty slot. Never overwrite another edit or run AI on a repair.
      const result = await db.from("trades").update({ screenshot_url: path }).eq("id", id).is("screenshot_url", null).select("id").maybeSingle();
      if (result.error) throw result.error;
      if (!result.data) {
        await bucket.remove([path]);
        return Response.json({ error: "Eintrag fehlt oder hat bereits ein Bild. Bitte neu laden." }, { status: 409 });
      }
    }
    return Response.json({ screenshotPath: path }, { status: 201 });
  } catch {
    return Response.json({ error: "Bild konnte nicht gespeichert werden. Bitte die Verbindung prüfen und erneut versuchen." }, { status: 503 });
  }
}
