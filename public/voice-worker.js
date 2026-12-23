import { env, pipeline } from "./whisper-v3/transformers.min.js";

env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.wasmPaths = new URL("./whisper-v3/", self.location.href).href;

self.onmessage = async ({ data }) => {
  try {
    const transcribe = await pipeline("automatic-speech-recognition", "Xenova/whisper-tiny", {
      device: "wasm", dtype: "q8",
    });
    self.postMessage({ progress: true });
    const output = await transcribe(data, {
      language: "german", task: "transcribe", chunk_length_s: 30, stride_length_s: 5,
    });
    self.postMessage({ text: output.text.trim() });
  } catch (error) {
    console.warn("Lokales Sprachmodell", error);
    self.postMessage({ error: true });
  }
};
