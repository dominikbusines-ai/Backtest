import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { randomInt } from "node:crypto";
import ts from "typescript";
import { z } from "zod";

function load(file, dependencies = {}) {
  const code = ts.transpileModule(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const loadedModule = { exports: {} };
  new Function("require", "module", "exports", code)((name) => { if (!(name in dependencies)) throw Error(name); return dependencies[name]; }, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}
const images = load("lib/note-images.ts", { zod: { z } });
const schemas = load("lib/note-schema.ts", { zod: { z }, "@/lib/note-images": images });
const id = "10000000-0000-4000-8000-000000000001", imageId = "10000000-0000-4000-8000-000000000002";
const attachment = { id: imageId, path: `${id}/${imageId}.jpg`, name: "Chart.jpg", marks: [{ tool: "arrow", color: "#ff3838", points: [{ x: 0.1, y: 0.2 }, { x: 0.7, y: 0.8 }] }] };
const noteInput = { id, title: "Beobachtung", content: "Der Entry war zu früh.", images: [attachment] };
function fixture() {
  const state = { files: new Map(), notes: new Map(), exists: false, public: false, failUpload: false, conflict: false, titleCalls: 0, uploads: [] };
  const supabase = {
    storage: {
      getBucket: async () => state.exists ? { data: { public: state.public } } : { error: { statusCode: 404 } },
      createBucket: async (_, options) => { assert.equal(options.public, false); state.exists = true; return {}; },
      from: () => ({
        download: async (path) => state.files.has(path) ? { data: new Blob([state.files.get(path)]) } : { error: { statusCode: 404 } },
        upload: async (path, body, options) => {
          state.uploads.push(path); assert.equal(options.upsert, false);
          if (state.failUpload) return { error: { statusCode: 503 } };
          if (state.files.has(path)) return { error: { statusCode: 409 } };
          state.files.set(path, body); return {};
        },
        createSignedUrl: async (path) => ({ data: { signedUrl: `https://example.test/private/${path}` } }),
      }),
    },
    from: (table) => {
      assert.equal(table, "journal_notes");
      const filters = {}; let changes, inserting = false;
      const matches = (note) => note && Object.entries(filters).every(([key, value]) => key === "updated_at" ? images.noteRevisionKey(note[key]) === images.noteRevisionKey(value) : note[key] === value);
      const execute = async () => {
        if (inserting) {
          if (state.notes.has(changes.id)) return { error: { code: "23505" } };
          const note = { ...changes, updated_at: changes.updated_at.replace("Z", "+00:00") };
          state.notes.set(note.id, note); return { data: note };
        }
        const note = state.notes.get(filters.id);
        if (!matches(note)) return { data: null };
        if (changes) {
          if (state.conflict) return { data: null };
          const updated = { ...note, ...changes, updated_at: changes.updated_at.replace("Z", "+00:00") };
          state.notes.set(note.id, updated); return { data: updated };
        }
        return { data: note };
      };
      const query = { select: () => query, eq: (key, value) => { filters[key] = value; return query; }, maybeSingle: execute, single: execute,
        insert: (value) => { changes = value; inserting = true; return query; }, update: (value) => { changes = value; return query; } };
      return query;
    },
  };
  const store = load("lib/note-image-store.ts", { "node:crypto": { randomInt }, "@/lib/supabase-server": { requireSupabase: () => supabase }, "@/lib/note-images": images });
  const common = { "next/server": { NextResponse: { json: (body, init) => Response.json(body, init), redirect: (url, init) => new Response(null, { ...init, headers: { ...init.headers, Location: url } }) } }, "@/lib/supabase-server": { requireSupabase: () => supabase }, "@/lib/note-images": images, "@/lib/note-image-store": store };
  const route = load("app/api/notes/route.ts", { ...common, "@/lib/note-schema": schemas, "@/lib/note-ai": { completeNoteTitle: async (value) => { state.titleCalls++; return { title: value.title, warning: "" }; } } });
  const media = load("app/api/notes/images/route.ts", { ...common, zod: { z } });
  return { state, store, route, media };
}
const request = (method, body) => new Request("http://localhost/api/notes", { method, body: JSON.stringify(body) });

test("Image metadata bounds, ownership and normalized touch coordinates", () => {
  assert.deepEqual(images.ownedNoteImages(id, [attachment]), [attachment]);
  assert.throws(() => images.ownedNoteImages(imageId, [attachment]));
  assert.throws(() => images.noteImagesSchema.parse([attachment, attachment]));
  assert.throws(() => images.noteImageSchema.parse({ ...attachment, path: "../private/file.jpg" }));
  assert.throws(() => images.imageMarkSchema.parse({ ...attachment.marks[0], points: [{ x: -1, y: 0 }, { x: 0, y: 0 }] }));
  const desktop = images.normalizedMarkPoint(150, 100, { left: 50, top: 50, width: 400, height: 200 });
  const phone = images.normalizedMarkPoint(75, 50, { left: 25, top: 25, width: 200, height: 100 });
  assert.deepEqual(desktop, phone); assert.deepEqual(phone, { x: 0.25, y: 0.25 });
  assert.deepEqual(images.normalizedMarkPoint(-30, 400, { left: 0, top: 0, width: 100, height: 100 }), { x: 0, y: 1 });
});

test("Storage revision keys preserve microseconds across Postgres timestamp formatting", () => {
  assert.equal(images.noteRevisionKey("2026-12-11T12:00:00.123400Z"), images.noteRevisionKey("2026-12-11T13:00:00.1234+01:00"));
  assert.notEqual(images.noteRevisionKey("2026-12-11T12:00:00.123400Z"), images.noteRevisionKey("2026-12-11T12:00:00.123401Z"));
});

test("Saving, reloading and retrying an illustrated note preserve all marks without duplicate title calls", async () => {
  const { route, store, state, media } = fixture();
  const created = await route.POST(request("POST", noteInput));
  assert.equal(created.status, 201);
  const { note } = await created.json();
  assert.equal(note.images, undefined); // No unsupported SQL columns.
  assert.deepEqual(await store.readNoteImages(id, note.updated_at), [attachment]);
  const retry = await route.POST(request("POST", noteInput));
  assert.equal(retry.status, 200); assert.equal(state.titleCalls, 1);
  const read = await media.GET(new Request(`http://localhost/api/notes/images?note_id=${id}&version=${encodeURIComponent(note.updated_at)}`));
  assert.deepEqual((await read.json()).images, [attachment]);
  const differentImages = await route.POST(request("POST", { ...noteInput, images: [] }));
  assert.equal(differentImages.status, 409);
});

test("Legacy text edits preserve attachments; explicit removal creates an empty new revision", async () => {
  const { route, store } = fixture();
  const { note } = await (await route.POST(request("POST", noteInput))).json();
  const { images: unused, ...legacy } = noteInput;
  assert.ok(unused);
  const changed = await route.PATCH(request("PATCH", { ...legacy, content: "Neue Erkenntnis", updated_at: note.updated_at }));
  assert.equal(changed.status, 200);
  const updated = (await changed.json()).note;
  assert.deepEqual(await store.readNoteImages(id, updated.updated_at), [attachment]);
  const removed = await route.PATCH(request("PATCH", { ...legacy, images: [], updated_at: updated.updated_at }));
  assert.equal(removed.status, 200);
  assert.deepEqual(await store.readNoteImages(id, (await removed.json()).note.updated_at), []);
  assert.deepEqual(await store.readNoteImages(id, note.updated_at), [attachment]);
});

test("Failed image storage and concurrent SQL changes never replace a saved image revision", async () => {
  const { route, store, state } = fixture();
  const { note } = await (await route.POST(request("POST", noteInput))).json();
  state.failUpload = true;
  assert.equal((await route.PATCH(request("PATCH", { ...noteInput, images: [], updated_at: note.updated_at }))).status, 503);
  assert.equal(state.notes.get(id).updated_at, note.updated_at);
  state.failUpload = false; state.conflict = true;
  assert.equal((await route.PATCH(request("PATCH", { ...noteInput, images: [], updated_at: note.updated_at }))).status, 409);
  assert.deepEqual(await store.readNoteImages(id, state.notes.get(id).updated_at), [attachment]);
});

test("Uploads validate image bytes and private storage; signing rejects unsafe paths", async () => {
  const { media, state } = fixture();
  const form = new FormData(); form.set("note_id", id); form.set("file", new Blob(["<svg></svg>"], { type: "image/jpeg" }), "fake.jpg");
  assert.equal((await media.POST(new Request("http://localhost", { method: "POST", body: form }))).status, 400);
  assert.equal(state.uploads.length, 0);
  form.set("file", new Blob([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==", "base64")], { type: "image/png" }), "chart.png");
  const result = await media.POST(new Request("http://localhost", { method: "POST", body: form }));
  assert.equal(result.status, 201);
  assert.equal(state.public, false); assert.ok((await result.json()).image.path.startsWith(`${id}/`));
  assert.equal((await media.GET(new Request("http://localhost/?path=../../secret"))).status, 400);
});

test("Pointer strokes keep relative positions and Undo updates the editable annotation layer", () => {
  const slots = []; let cursor = 0;
  const react = { useState: (initial) => { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], (value) => { slots[i] = value; }]; }, useRef: (initial) => { const i = cursor++; if (!(i in slots)) slots[i] = { current: initial }; return slots[i]; }, useId: () => "test", useEffect: () => {} };
  const nodes = (node) => !node || typeof node !== "object" ? [] : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
  const priorDocument = globalThis.document; globalThis.document = { body: {} };
  try {
    const component = load("components/note-image-editor.tsx", { react, "react-dom": { createPortal: (element) => element }, "react/jsx-runtime": { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) }, "@/lib/note-images": images });
    let current = { ...attachment, marks: [] };
    const render = () => { cursor = 0; return nodes(component.NoteImageEditor({ image: current, onChange: (marks) => { current = { ...current, marks }; }, onClose: () => {} })); };
    render().find((node) => node.type === "img").props.onLoad();
    const drawing = render().find((node) => node.props.onPointerDown);
    const target = { setPointerCapture: () => {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 100 }) };
    const event = { pointerId: 1, isPrimary: true, button: 0, clientX: 20, clientY: 20, currentTarget: target, preventDefault: () => {} };
    drawing.props.onPointerDown(event);
    drawing.props.onPointerUp({ ...event, clientX: 100, clientY: 70 });
    assert.equal(current.marks.length, 1); assert.deepEqual(current.marks[0].points.at(-1), { x: 0.5, y: 0.7 });
    render().find((node) => node.type === "button" && node.props.children === "Rückgängig").props.onClick();
    assert.deepEqual(current.marks, []);
  } finally { globalThis.document = priorDocument; }
});
