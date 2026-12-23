import { copyFileSync, mkdirSync } from "node:fs";
const dir = "public/whisper-v3";
mkdirSync(dir, { recursive: true });
for (const name of ["transformers.min.js", "ort-wasm-simd-threaded.jsep.mjs", "ort-wasm-simd-threaded.jsep.wasm"]) {
  copyFileSync("node_modules/@huggingface/transformers/dist/" + name, dir + "/" + name);
}
