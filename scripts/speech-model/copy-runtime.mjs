// Copies the speech library's WebAssembly runtime into public/ort/<version>/, so that it is served by our own
// site. Run before `dev` and `build`.
import { copyFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The runtime is a dependency of the library, so it is looked up from there.
const library = createRequire(import.meta.url).resolve("@huggingface/transformers");
const dist = dirname(createRequire(library).resolve("onnxruntime-web"));
const { version } = JSON.parse(readFileSync(join(dist, "../package.json"), "utf8"));

const ort = fileURLToPath(new URL("../../public/ort/", import.meta.url));
rmSync(ort, { recursive: true, force: true });
mkdirSync(join(ort, version), { recursive: true });
for (const name of ["ort-wasm-simd-threaded.asyncify.mjs", "ort-wasm-simd-threaded.asyncify.wasm"]) {
  copyFileSync(join(dist, name), join(ort, version, name));
}
