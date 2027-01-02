// The speech model's files, kept in the browser's Cache API so that they are downloaded once. Each is
// stored under its address with its size, which the manifest gives and the download checks.
import { z } from "zod";
import { publicEnv } from "@/lib/env";

export const MODEL_VERSION = "turbo-q4f16-v1";
const CACHE_NAME = "crab-speech-model";
const MANIFEST = "manifest.json";

const manifestSchema = z.object({
  version: z.literal(MODEL_VERSION),
  files: z.array(z.object({ path: z.string().min(1), size: z.number().int().nonnegative() })).min(1),
});

type ModelFile = z.infer<typeof manifestSchema>["files"][number];

export type ModelState = "absent" | "partial" | "complete";

export type DownloadProblem = "storage-full" | "network" | "wrong-size";

export class ModelDownloadError extends Error {
  constructor(
    readonly problem: DownloadProblem,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "ModelDownloadError";
  }
}

function versionUrl() {
  const base = publicEnv.NEXT_PUBLIC_SPEECH_MODEL_URL;
  if (!base) throw new Error("NEXT_PUBLIC_SPEECH_MODEL_URL is not set.");
  return `${base}/${MODEL_VERSION}/`;
}

const isStored = async (cache: Cache, file: ModelFile) => (await cache.match(versionUrl() + file.path))?.headers.get("content-length") === String(file.size);

/** Returns a stored file of the model, or undefined if it isn't stored. */
export async function storedFile(path: string): Promise<Response | undefined> {
  return (await caches.open(CACHE_NAME)).match(versionUrl() + path);
}

/** Says how much of the model is stored. Browsers may delete stored files, so ask before each use. */
export async function modelState(): Promise<ModelState> {
  const cache = await caches.open(CACHE_NAME);
  const stored = await cache.match(versionUrl() + MANIFEST);
  if (!stored) return "absent";
  const manifest = manifestSchema.safeParse(await stored.json().catch(() => null));
  if (!manifest.success) return "absent";

  const found = await Promise.all(manifest.data.files.map((file) => isStored(cache, file)));
  if (found.every(Boolean)) return "complete";
  return found.some(Boolean) ? "partial" : "absent";
}

/** Deletes every stored file of the model. */
export async function removeModel(): Promise<void> {
  await caches.delete(CACHE_NAME);
}

/** The error to report for a failure while getting `what`. A cancelled download stays a cancellation. */
function downloadError(error: unknown, what: string, signal?: AbortSignal): unknown {
  if (signal?.aborted) return signal.reason;
  if (error instanceof ModelDownloadError) return error;
  if (error instanceof Error && error.name === "QuotaExceededError") {
    return new ModelDownloadError("storage-full", "There isn't enough room to store the speech model.", { cause: error });
  }
  return new ModelDownloadError("network", `Couldn't download ${what}.`, { cause: error });
}

async function request(url: string, signal?: AbortSignal) {
  // The files are kept in our cache; a second copy in the browser's HTTP cache would waste the space.
  const response = await fetch(url, { cache: "no-store", signal });
  if (!response.ok || !response.body) throw new Error(`${url} answered ${response.status}.`);
  return { response, body: response.body };
}

/** Streams one file into the cache, so that a large one is never held in memory. */
async function storeFile(cache: Cache, file: ModelFile, onBytes: (bytes: number) => void, signal?: AbortSignal) {
  const url = versionUrl() + file.path;
  const wrongSize = () => new ModelDownloadError("wrong-size", `${file.path} doesn't have the size the manifest gives.`);
  // Why the stream broke off: a cache rejects with an error of its own, which doesn't say.
  let failure: unknown;
  try {
    const reader = (await request(url, signal)).body.getReader();
    let received = 0;
    const counted = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { done, value } = await reader.read();
          received += value?.byteLength ?? 0;
          if (received > file.size || (done && received !== file.size)) throw wrongSize();
          if (done) return controller.close();
          onBytes(received);
          controller.enqueue(value);
        } catch (error) {
          failure = error;
          void reader.cancel().catch(() => {});
          controller.error(error);
        }
      },
      cancel: (reason) => reader.cancel(reason),
    });
    await cache.put(url, new Response(counted, { headers: { "content-length": String(file.size), "content-type": "application/octet-stream" } }));
  } catch (error) {
    await cache.delete(url);
    throw downloadError(failure ?? error, file.path, signal);
  }
}

async function fetchManifest(cache: Cache, signal?: AbortSignal) {
  const url = versionUrl() + MANIFEST;
  try {
    const { response } = await request(url, signal);
    const text = await response.text();
    const manifest = manifestSchema.parse(JSON.parse(text));
    await cache.put(url, new Response(text, { headers: { "content-type": "application/json" } }));
    return manifest;
  } catch (error) {
    throw downloadError(error, MANIFEST, signal);
  }
}

/**
 * Downloads the files that aren't stored yet. `onProgress` counts bytes over all files. Cancelling keeps the
 * files that are finished. Rejects with a ModelDownloadError, or with the signal's reason when cancelled.
 */
export async function downloadModel({ onProgress, signal }: { onProgress?: (loaded: number, total: number) => void; signal?: AbortSignal } = {}): Promise<void> {
  // Asks the browser not to delete the files on its own. Not awaited, as a browser may ask the user.
  void navigator.storage?.persist?.().catch(() => {});

  const cache = await caches.open(CACHE_NAME);
  const { files } = await fetchManifest(cache, signal);
  const total = files.reduce((sum, file) => sum + file.size, 0);
  let loaded = 0;
  for (const file of files) {
    signal?.throwIfAborted();
    if (!(await isStored(cache, file))) await storeFile(cache, file, (bytes) => onProgress?.(loaded + bytes, total), signal);
    loaded += file.size;
    onProgress?.(loaded, total);
  }

  // Only now that this version is whole are the files of others deleted.
  const current = versionUrl();
  const outdated = (await cache.keys()).filter((key) => !key.url.startsWith(current));
  await Promise.all(outdated.map((key) => cache.delete(key)));
}
