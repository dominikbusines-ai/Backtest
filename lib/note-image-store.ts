import { randomInt } from "node:crypto";
import { requireSupabase } from "@/lib/supabase-server";
import { MAX_IMAGE_BYTES, noteRevisionKey, ownedNoteImages, type NoteImage } from "@/lib/note-images";

export const noteImageBucket = "edgelog-note-images-v1";
function missing(error: unknown) {
  const value = error && typeof error === "object" ? error as Record<string, unknown> : {};
  return Number(value.statusCode ?? value.status) === 404 || /^(bucket not found|object not found|the resource was not found)$/i.test(String(value.message));
}
export async function ensureNoteImageStore() {
  const storage = requireSupabase().storage;
  const existing = await storage.getBucket(noteImageBucket);
  if (!existing.error) {
    if (existing.data.public !== false) throw new Error("Der Notiz-Bildspeicher muss privat sein.");
    return;
  }
  if (!missing(existing.error)) throw new Error("Bildspeicher nicht erreichbar.");
  const created = await storage.createBucket(noteImageBucket, { public: false, allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "application/json"], fileSizeLimit: MAX_IMAGE_BYTES });
  if (created.error) {
    const retry = await storage.getBucket(noteImageBucket);
    if (retry.error || retry.data.public !== false) throw new Error("Bildspeicher konnte nicht eingerichtet werden.");
  }
}
export async function readNoteImages(noteId: string, version: string): Promise<NoteImage[]> {
  ownedNoteImages(noteId, []);
  const result = await requireSupabase().storage.from(noteImageBucket).download(`manifests/${noteId}/${noteRevisionKey(version)}.json`);
  if (result.error) {
    if (missing(result.error)) return [];
    throw new Error("Notizbilder konnten nicht geladen werden.");
  }
  return ownedNoteImages(noteId, JSON.parse(await result.data.text()));
}

// Store an immutable image revision BEFORE changing the SQL note. A failed SQL write
// leaves only an unused revision; it cannot change the attachments of the saved note.
export async function prepareNoteImages(noteId: string, value: unknown, previousVersion?: string) {
  const images = ownedNoteImages(noteId, value);
  const millis = Math.max(Date.now(), previousVersion ? Date.parse(previousVersion) + 1 : 0);
  await ensureNoteImageStore();
  const body = JSON.stringify(images);
  if (Buffer.byteLength(body) > MAX_IMAGE_BYTES) throw new Error("Zu viele Markierungen. Bitte einige entfernen.");
  for (let attempt = 0; attempt < 5; attempt++) {
    const version = new Date(millis + attempt).toISOString().replace("Z", `${String(randomInt(1000)).padStart(3, "0")}Z`);
    const { error } = await requireSupabase().storage.from(noteImageBucket).upload(`manifests/${noteId}/${noteRevisionKey(version)}.json`, body, { contentType: "application/json", upsert: false, cacheControl: "0" });
    if (!error) return version;
    if (Number(error.statusCode) !== 409 && error.message !== "The resource already exists") throw new Error("Bilder und Markierungen konnten nicht gespeichert werden.");
  }
  throw new Error("Notizversion konnte nicht angelegt werden. Bitte erneut speichern.");
}
