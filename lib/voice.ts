export const transcriptHeading = "🎙 Transkript";

export function splitVoice(content: string) {
  const match = /(?:^|\n)🎙 Transkript\n/.exec(content);
  if (!match) return { body: content, transcript: "" };
  return { body: content.slice(0, match.index).trimEnd(), transcript: content.slice(match.index + match[0].length).trim() };
}

// Extract representative original sentences without inventing trading details.
export function shortVersion(text: string) {
  const sentences = text.match(/[^.!?]+[.!?]*/gu)?.map(s => s.trim()).filter(Boolean) ?? [];
  const tokens = sentences.map(s => [...new Set(s.toLowerCase().match(/\p{L}{5,}/gu) ?? [])]);
  const frequency = new Map<string, number>();
  for (const word of tokens.flat()) frequency.set(word, (frequency.get(word) ?? 0) + 1);
  const ranked = sentences.map((value, i) => ({
    value, i, score: tokens[i].reduce((sum, w) => sum + (frequency.get(w) ?? 0), 0) / Math.sqrt(1 + tokens[i].length)
      + (/Fehler|nächste|deshalb|wichtig|künftig|sollte|gelernt|darum/i.test(value) ? 3 : 0),
  }));
  const result = ranked.sort((a,b) => b.score - a.score).slice(0, sentences.length > 3 ? 2 : 1)
    .sort((a,b) => a.i - b.i).map(s => s.value).join(" ");
  return result.length > 340 ? result.slice(0,337).replace(/\s+\S*$/, "") + "…" : result;
}

export async function clipStore(id: string, value?: Blob | null): Promise<Blob | undefined> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("edgelog-audio", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("clips");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
  try {
    return await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction("clips", value === undefined ? "readonly" : "readwrite");
      const store = tx.objectStore("clips");
      const request = value === undefined ? store.get(id) : value ? store.put(value, id) : store.delete(id);
      tx.oncomplete = () => resolve(request.result instanceof Blob ? request.result : undefined);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
