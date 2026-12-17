import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { z } from "zod";

function load(file, dependencies = {}) {
  const code = ts.transpileModule(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("require", "exports", code)((name) => { if (!(name in dependencies)) throw Error(name); return dependencies[name]; }, exports);
  return exports;
}
const charts = load("lib/trade-screenshot.ts");
const id = "10000000-0000-4000-8000-000000000001";
const path = `2026-12-15/${id}.png`;
const file = new File([readFileSync(new URL("../public/og.png", import.meta.url))], "chart.png", { type: "image/png" });
function fixture() {
  const files = new Set(), edits = [];
  const row = { id, screenshot_url: null, trade_mode: "live", instrument: "MNQZ26" };
  const bucket = {
    upload: async (name) => { files.add(name); return {}; },
    remove: async ([name]) => { files.delete(name); },
  };
  const db = { storage: { from: (name) => { assert.equal(name, "trade-screenshots"); return bucket; } }, from: (table) => {
    let changes;
    const q = {
      select: () => q, update: (value) => { changes = value; edits.push(value); return q; },
      eq: (field, value) => { assert.equal(field, "id"); assert.equal(value, id); return q; },
      is: (field, value) => { assert.equal(field, "screenshot_url"); assert.equal(value, null); return q; },
      single: async () => ({ data: row }),
      maybeSingle: async () => ({ data: row.screenshot_url ? null : Object.assign(row, changes) }),
      order: () => q, in: () => ({ data: [] }),
      data: table === "trades" ? Array.from({ length: 108 }, (_, i) => ({ id: String(i), screenshot_url: i < 101 ? path : null })) : [],
    };
    return q;
  } };
  let signs = 0;
  const deps = { zod: { z }, "@/lib/trade-screenshot": charts, "@/lib/note-images": load("lib/note-images.ts", { zod: { z } }),
    "@/lib/instruments": load("lib/instruments.ts"), "@/lib/supabase-server": {
      requireSupabase: () => db, signScreenshot: async () => `https://example.test/chart?token=${++signs}`,
    } };
  const route = load("app/api/trades/images/route.ts", deps);
  const data = load("lib/trade-data.ts", deps);
  async function upload(attach, image = file) {
    const body = new FormData(); body.set("image", image);
    if (attach) body.set("trade_id", id);
    return route.POST(new Request("http://localhost/api/trades/images", { method: "POST", body }));
  }
  return { files, row, edits, route, data, upload, signs: () => signs };
}
test("108 trades retain all 101 linked charts without requesting a single signed URL upfront", async () => {
  const f = fixture();
  const rows = await f.data.listTrades();
  assert.equal(rows.length, 108);
  assert.equal(rows.filter((row) => row.screenshot_signed_url).length, 101);
  assert.equal(f.signs(), 0);
  const url = new URL(rows[0].screenshot_signed_url, "http://localhost");
  const a = await f.route.GET(new Request(url)), b = await f.route.GET(new Request(url));
  assert.equal(a.status, 307);
  assert.match(a.headers.get("cache-control"), /no-store/);
  assert.notEqual(a.headers.get("location"), b.headers.get("location"));
  url.searchParams.set("path", "../private");
  assert.equal((await f.route.GET(new Request(url))).status, 400);
  assert.equal(f.signs(), 2);
});
test("Chart upload works independently of AI and rejects a disguised text file", async () => {
  const f = fixture();
  assert.equal((await f.upload(false, new File(["text"], "chart.png", { type: "image/png" }))).status, 400);
  const result = await f.upload(false);
  assert.equal(result.status, 201);
  assert.ok(f.files.has((await result.json()).screenshotPath));
  assert.equal(f.edits.length, 0);
});
test("Repair changes only the missing link and never replaces an existing chart", async () => {
  const f = fixture();
  assert.equal((await f.upload(true)).status, 201);
  const original = f.row.screenshot_url;
  assert.deepEqual(f.edits[0], { screenshot_url: original });
  assert.equal((await f.upload(true)).status, 409);
  assert.deepEqual([...f.files], [original]);
  assert.equal(f.row.screenshot_url, original);
});
test("Editing a stale draft preserves an existing chart unless removal is explicit", async () => {
  const f = fixture();
  f.row.screenshot_url = path;
  const input = { trade_mode: "live", instrument: "MNQZ26", tag_ids: [], screenshot_url: null };
  await f.data.updateTrade(id, input);
  assert.ok(!("screenshot_url" in f.edits[0]));
  await f.data.updateTrade(id, input, true);
  assert.equal(f.edits[1].screenshot_url, null);
});
