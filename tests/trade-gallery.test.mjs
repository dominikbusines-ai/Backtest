import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const code = ts.transpileModule(readFileSync(new URL("../lib/trade-gallery.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const loaded = { exports: {} };
new Function("module", "exports", code)(loaded, loaded.exports);
const { tradeSlides, galleryIndex, swipeStep } = loaded.exports;

test("Gallery follows the filtered trade order, skips missing charts and retains exact detail links", () => {
  const rows = [
    { id: "live-new", trade_mode: "live", trade_date: "2026-12-11", trade_time: "14:30:00", instrument: "MESZ26", screenshot_signed_url: "https://example.test/one" },
    { id: "backtest", trade_mode: "backtest", trade_date: "2026-11-10", instrument: "MES SEP26", screenshot_signed_url: "https://example.test/two" },
    { id: "no-image", trade_mode: "live", trade_date: "2026-11-09", screenshot_signed_url: null },
    { id: "live-old", trade_mode: "live", trade_date: "2026-11-08", instrument: "MNQZ26", screenshot_signed_url: "https://example.test/three" },
  ];
  const copy = JSON.stringify(rows);
  const slides = tradeSlides(rows.filter((row) => row.trade_mode === "live"));
  assert.deepEqual(slides.map((slide) => slide.id), ["live-new", "live-old"]);
  assert.equal(slides[0].caption, "Live · MESZ26 · 11.12.2026 · 14:30");
  assert.equal(slides[1].href, "/trades/live-old");
  assert.equal(slides[1].src, "https://example.test/three");
  assert.equal(JSON.stringify(rows), copy);
  assert.deepEqual(tradeSlides([]), []);
});

test("Rapid navigation stays inside the gallery, including single images and list shrinkage", () => {
  let current = 0;
  for (let i = 0; i < 50; i++) current = galleryIndex(current, 1, 3);
  assert.equal(current, 2);
  assert.equal(galleryIndex(current, 0, 1), 0);
  for (let i = 0; i < 50; i++) current = galleryIndex(current, -1, 3);
  assert.equal(current, 0);
  assert.equal(galleryIndex(0, 1, 0), 0);
});

test("Horizontal swipes change charts; taps, short drags and vertical scrolling do not", () => {
  assert.equal(swipeStep(-90, 15), 1);
  assert.equal(swipeStep(90, -15), -1);
  for (const [x, y] of [[0, 0], [30, 0], [60, 100], [-60, 60]]) assert.equal(swipeStep(x, y), 0);
});
