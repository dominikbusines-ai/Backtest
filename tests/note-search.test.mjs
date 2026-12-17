import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

function load(file, dependencies = {}) {
  const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const loadedModule = { exports: {} };
  new Function("require", "module", "exports", code)((name) => {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
    return dependencies[name];
  }, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}
import { z } from "zod";

const helpers = load("lib/note-search.ts");
const rows = [{ id: "1", title: "Checkliste", content: "x".repeat(445) + "Bestätigung fehlte", updated_at: "v1", images: ["private-image"] }];

test("literal search matches titles and text, preserving original excerpts", () => {
  assert.equal(helpers.literalHits(rows, " CHECKLISTE ")[0].id, "1");
  assert.match(helpers.literalHits(rows, "bestätigung")[0].excerpt, /Bestätigung fehlte/);
  assert.deepEqual(helpers.literalHits(rows, " "), []);
});

test("passage selection keeps the best original per note and rejects unknown references", () => {
  const parts = helpers.passages(rows);
  assert.deepEqual(helpers.selectedHits(parts, [1, 0]), [{id:"1", version:"v1", excerpt:rows[0].content.slice(400)}]);
  assert.throws(() => helpers.selectedHits(parts, [2]));
});

test("AI search skips blank queries and sends only text for semantic matching", async () => {
  const calls = [];
  class FakeAnthropic {
    messages = { parse: async (args) => {
      calls.push(args.messages[0].content);
      return { stop_reason:"end_turn", parsed_output:{ indices:[1] } };
    }};
  }
  const db = {select:()=>db, order:()=>db, range:async()=>({data:rows})};
  const {POST} = load("app/api/notes/search/route.ts", {
    "@anthropic-ai/sdk": FakeAnthropic,
    "@anthropic-ai/sdk/helpers/json-schema": {jsonSchemaOutputFormat:s=>s},
    zod:{z}, "@/lib/note-search":helpers,
    "@/lib/supabase-server":{requireSupabase:()=>({from:()=>db})}
  });
  const search = query => POST(new Request("http://localhost", {method:"POST",body:JSON.stringify({query})}));
  assert.equal((await search(" ")).status,400);
  assert.equal(calls.length,0);
  const result = await (await search("Zu früh eingestiegen?")).json();
  assert.match(result.hits[0].excerpt,/Bestätigung fehlte/);
  assert.equal(calls.length,1);
  assert.doesNotMatch(calls[0],/private-image/);
});
