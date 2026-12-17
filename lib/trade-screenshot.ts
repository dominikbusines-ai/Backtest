export const isChartPath = (path: unknown): path is string => typeof path === "string" &&
  /^\d{4}-\d{2}-\d{2}\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(png|jpg|webp)$/i.test(path);

export const chartSrc = (path: string) => `/api/trades/images?path=${encodeURIComponent(path)}`;

export async function uploadChart(image: File, tradeId?: string, signal?: AbortSignal) {
  const body = new FormData();
  body.set("image", image);
  if (tradeId) body.set("trade_id", tradeId);
  const response = await fetch("/api/trades/images", { method: "POST", body, signal });
  const data = await response.json().catch(() => null);
  if (!response.ok || !isChartPath(data?.screenshotPath)) {
    throw new Error(data?.error || "Bild konnte nicht hochgeladen werden. Bitte erneut versuchen.");
  }
  return data.screenshotPath as string;
}

export async function optimizeImage(file: File): Promise<File> {
  if (file.size <= 4 * 1024 * 1024) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) { bitmap.close(); throw new Error("Bild konnte nicht vorbereitet werden."); }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  if (!blob || blob.size > 4 * 1024 * 1024) throw new Error("Bild zu groß. Bitte einen kleineren Ausschnitt wählen.");
  return new File([blob], file.name.replace(/\.[^.]+$/, ".jpg"), { type: "image/jpeg" });
}
