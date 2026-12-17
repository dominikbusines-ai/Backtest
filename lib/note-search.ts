import type { JournalNote } from "@/lib/note-schema";

type Source = Pick<JournalNote, "id" | "title" | "content" | "updated_at">;
export type NoteHit = { id: string; version: string; excerpt: string };

export function literalHits(notes: Source[], query: string): NoteHit[] {
  const term = query.trim().toLocaleLowerCase("de");
  if (!term) return [];
  return notes.flatMap((note) => {
    const at = note.content.toLocaleLowerCase("de").indexOf(term);
    if (at < 0 && !note.title.toLocaleLowerCase("de").includes(term)) return [];
    const start = Math.max(0, at - 55);
    return [{ id: note.id, version: note.updated_at, excerpt: (start ? "…" : "") + note.content.slice(start, start + 210) }];
  });
}

// Keep exact source offsets out of the model's hands. It only chooses passage numbers.
export function passages(notes: Source[]) {
  return notes.flatMap((note) => {
    const parts = [];
    for (let start = 0; start < note.content.length; start += 400) {
      parts.push({ id: note.id, version: note.updated_at, title: note.title, excerpt: note.content.slice(start, start + 450) });
      if (start + 450 >= note.content.length) break;
    }
    return parts;
  });
}

export function selectedHits(parts: ReturnType<typeof passages>, indices: number[]): NoteHit[] {
  const seen = new Set<string>();
  const hits: NoteHit[] = [];
  for (const index of indices) {
    const part = parts[index];
    if (!part || !Number.isInteger(index)) throw new Error("Unbekannte Textstelle");
    if (seen.has(part.id)) continue;
    seen.add(part.id);
    hits.push({ id: part.id, version: part.version, excerpt: part.excerpt });
  }
  return hits;
}
