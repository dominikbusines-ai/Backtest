import { z } from "zod";

export const MAX_NOTE_IMAGES = 8;
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
export const MAX_IMAGE_MARK_POINTS = 4000;
const uuid = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
export const noteImagePathSchema = z.string().regex(new RegExp(`^${uuid}/${uuid}\\.(jpg|png|webp)$`));
export const markPointSchema = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });
export const imageMarkSchema = z.object({
  tool: z.enum(["pen", "arrow", "rectangle"]), color: z.enum(["#ff3838", "#ffe600", "#baff46"]),
  points: z.array(markPointSchema).min(2).max(2000),
});
export const noteImageSchema = z.object({
  id: z.string().uuid(), path: noteImagePathSchema, name: z.string().max(160),
  marks: z.array(imageMarkSchema).max(100),
}).refine((image) => image.marks.reduce((count, mark) => count + mark.points.length, 0) <= MAX_IMAGE_MARK_POINTS, "Zu viele Markierungen im Bild.");
export const noteImagesSchema = z.array(noteImageSchema).max(MAX_NOTE_IMAGES).refine((images) => new Set(images.map((image) => image.id)).size === images.length, "Doppelte Bilder.");
export type NoteImage = z.infer<typeof noteImageSchema>;
export type ImageMark = z.infer<typeof imageMarkSchema>;
export type MarkPoint = z.infer<typeof markPointSchema>;
export const noteImageSrc = (path: string) => `/api/notes/images?path=${encodeURIComponent(path)}`;

export function ownedNoteImages(noteId: string, value: unknown) {
  z.string().uuid().parse(noteId);
  const images = noteImagesSchema.parse(value);
  if (images.some((image) => !image.path.startsWith(`${noteId}/${image.id}.`))) throw new Error("Bild gehört nicht zu dieser Notiz.");
  return images;
}

export function noteRevisionKey(value: string) {
  z.string().datetime({ offset: true }).parse(value);
  const fraction = (value.match(/\.(\d+)/)?.[1] ?? "").padEnd(6, "0").slice(0, 6);
  return `${new Date(value).toISOString().slice(0, 19).replace(/[-:]/g, "")}_${fraction}`;
}

export function imageMime(bytes: Uint8Array): { type: string; extension: string } | null {
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return { type: "image/jpeg", extension: "jpg" };
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((value, i) => bytes[i] === value)) return { type: "image/png", extension: "png" };
  if (String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return { type: "image/webp", extension: "webp" };
  return null;
}

export function normalizedMarkPoint(clientX: number, clientY: number, rect: { left: number; top: number; width: number; height: number }): MarkPoint {
  const bounded = (value: number) => Math.round(Math.max(0, Math.min(1, value)) * 10000) / 10000;
  return { x: bounded((clientX - rect.left) / Math.max(1, rect.width)), y: bounded((clientY - rect.top) / Math.max(1, rect.height)) };
}
