// Runs the speech model, away from the page's thread. The only file that imports the library, which
// reads the model from our stored files and its runtime from our own site: it may not download anything.
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";
import { MODEL_VERSION, storedFile } from "./modelFiles";
import type { EngineLanguage, EngineReply, EngineRequest } from "./protocol";

const SAMPLE_RATE = 16_000;

env.useCustomCache = true;
env.customCache = {
  // The library asks under several addresses; ours are the ones inside the model's folder.
  match: async (request: string) => {
    const path = request.split(`${MODEL_VERSION}/`)[1];
    return path ? storedFile(path) : undefined;
  },
  put: () => Promise.reject(new Error("The speech model's files are only stored by downloading the model.")),
};
// "Local" with fetching refused: a file that isn't stored is an error, and huggingface.co is never asked.
env.allowLocalModels = true;
env.allowRemoteModels = false;
env.fetch = (input) => Promise.reject(new Error(`The speech model may not download ${input}.`));
env.useBrowserCache = false;
env.useFSCache = false;
env.useWasmCache = false;

const runtime = env.backends.onnx;
// The library would load the runtime from a CDN; scripts/speech-model/copy-runtime.mjs puts it on our site.
const runtimePath = `${self.location.origin}/ort/${runtime.versions!.web}/ort-wasm-simd-threaded.asyncify`;
runtime.wasm!.wasmPaths = { mjs: `${runtimePath}.mjs`, wasm: `${runtimePath}.wasm` };
runtime.wasm!.numThreads = 1;

let transcriber: AutomaticSpeechRecognitionPipeline | null = null;

async function run(samples: Float32Array, options: { language: EngineLanguage; min_new_tokens?: number; max_new_tokens?: number }) {
  if (!transcriber) throw new Error("The speech model isn't loaded.");
  const output = await transcriber(samples, { task: "transcribe", ...options });
  return [output].flat()[0].text.trim();
}

async function load() {
  // These options are what keeps the memory use down; don't change one without measuring.
  transcriber = await pipeline("automatic-speech-recognition", MODEL_VERSION, {
    device: "webgpu",
    dtype: { encoder_model: "q4f16", decoder_model_merged: "q4f16" },
    use_external_data_format: true,
    session_options: {
      extra: { session: { use_device_allocator_for_initializers: "1" } },
      executionProviders: [{ name: "webgpu", storageBufferCacheMode: "lazyRelease" }],
    },
  });
  // The first run is slower, so it isn't left to the first piece.
  await run(new Float32Array(5 * SAMPLE_RATE), { language: "en" });
}

/** Times a fixed amount of work: quiet made-up noise and a set number of tokens. */
async function measure() {
  let seed = 1;
  const noise = Float32Array.from({ length: 12 * SAMPLE_RATE }, () => {
    seed = (seed * 16_807) % 2_147_483_647;
    return (seed / 2_147_483_647 - 0.5) * 0.02;
  });
  const timed = async () => {
    const start = performance.now();
    await run(noise, { language: "en", min_new_tokens: 45, max_new_tokens: 45 });
    return performance.now() - start;
  };
  await timed();
  return timed();
}

async function answer(request: EngineRequest): Promise<EngineReply> {
  const { id } = request;
  switch (request.type) {
    case "load":
      await load();
      return { id, type: "loaded" };
    case "transcribe":
      return { id, type: "text", text: await run(request.samples, { language: request.language }) };
    case "measure":
      return { id, type: "measured", ms: await measure() };
  }
}

const send = (reply: EngineReply) => self.postMessage(reply);
const failed = (id: number, error: unknown): EngineReply => ({ id, type: "failed", message: error instanceof Error ? error.message : String(error) });

let current = 0;
self.addEventListener("message", ({ data }: MessageEvent<EngineRequest>) => {
  current = data.id;
  answer(data).then(send, (error: unknown) => send(failed(data.id, error)));
});
// A promise the library lets fail doesn't reach the page by itself, and the request would wait for its time limit.
self.addEventListener("unhandledrejection", (event) => send(failed(current, event.reason)));
