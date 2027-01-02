import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const BASE = "http://models.test";
const VERSION = `${BASE}/turbo-q4f16-v1/`;

class FakeCache {
  stored = new Map<string, { body: Uint8Array; headers: Headers }>();
  full = false;
  async match(url: string) {
    const entry = this.stored.get(url);
    return entry && new Response(entry.body as BodyInit, { headers: entry.headers });
  }
  async put(url: string, response: Response) {
    if (this.full) throw new DOMException("no room", "QuotaExceededError");
    const body = new Uint8Array(await response.arrayBuffer());
    this.stored.set(url, { body, headers: response.headers });
  }
  async delete(key: string | { url: string }) {
    return this.stored.delete(typeof key === "string" ? key : key.url);
  }
  async keys() {
    return [...this.stored.keys()].map((url) => ({ url }));
  }
}

let cache: FakeCache;
/** What the server has; `listed` is what the manifest says, when it differs. */
let files: Record<string, number>;
let listed: Record<string, number>;
let offline: boolean;
const fetched: string[] = [];
const persist = vi.fn(async () => false);

const load = () => import("@/lib/transcription/modelFiles");

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.example");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.stubEnv("NEXT_PUBLIC_SPEECH_MODEL_URL", BASE);
  cache = new FakeCache();
  files = listed = { "config.json": 3, "onnx/weights": 5 };
  offline = false;
  fetched.length = 0;
  vi.stubGlobal("caches", { open: async () => cache, delete: async () => (cache.stored.clear(), true) });
  vi.stubGlobal("navigator", { storage: { persist } });
  vi.stubGlobal("fetch", async (url: string, { signal }: { signal?: AbortSignal }) => {
    if (offline) throw new TypeError("no network");
    signal?.throwIfAborted();
    const path = url.slice(VERSION.length);
    fetched.push(path);
    if (path === "manifest.json") {
      return Response.json({ version: "turbo-q4f16-v1", files: Object.entries(listed).map(([name, size]) => ({ path: name, size })) });
    }
    return new Response(new Uint8Array(files[path]));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const problem = (expected: string) => expect.objectContaining({ name: "ModelDownloadError", problem: expected });

describe("the stored speech model", () => {
  it("is absent, then complete after a download that reports every byte", async () => {
    const { downloadModel, modelState, storedFile } = await load();
    expect(await modelState()).toBe("absent");
    const progress: [number, number][] = [];
    await downloadModel({ onProgress: (loaded, total) => progress.push([loaded, total]) });
    expect(await modelState()).toBe("complete");
    expect(progress.at(-1)).toEqual([8, 8]);
    expect(progress.map(([loaded]) => loaded)).toEqual(progress.map(([loaded]) => loaded).toSorted((a, b) => a - b));
    expect((await (await storedFile("onnx/weights"))!.arrayBuffer()).byteLength).toBe(5);
    expect(persist).toHaveBeenCalled();
  });

  it("is partial once a file is deleted, and only that file is downloaded again", async () => {
    const { downloadModel, modelState } = await load();
    await downloadModel();
    cache.stored.delete(`${VERSION}onnx/weights`);
    expect(await modelState()).toBe("partial");
    fetched.length = 0;
    await downloadModel();
    expect(fetched).toEqual(["manifest.json", "onnx/weights"]);
  });

  it("keeps finished files when cancelled, and carries on later", async () => {
    const { downloadModel, modelState } = await load();
    const controller = new AbortController();
    const download = downloadModel({ signal: controller.signal, onProgress: (loaded) => loaded === 3 && controller.abort() });
    await expect(download).rejects.toMatchObject({ name: "AbortError" });
    expect(await modelState()).toBe("partial");
    fetched.length = 0;
    await downloadModel();
    expect(fetched).toEqual(["manifest.json", "onnx/weights"]);
    expect(await modelState()).toBe("complete");
  });

  it("tells a full disk, no network and a wrong size apart", async () => {
    const { downloadModel } = await load();
    cache.full = true;
    await expect(downloadModel()).rejects.toEqual(problem("storage-full"));
    cache.full = false;
    offline = true;
    await expect(downloadModel()).rejects.toEqual(problem("network"));
    offline = false;
    for (const size of [4, 6]) {
      files = { ...listed, "onnx/weights": size };
      await expect(downloadModel()).rejects.toEqual(problem("wrong-size"));
      expect(cache.stored.has(`${VERSION}onnx/weights`)).toBe(false);
    }
  });

  it("drops other versions only after a complete download, and can be removed", async () => {
    const { downloadModel, modelState, removeModel } = await load();
    const old = `${BASE}/older/config.json`;
    await cache.put(old, new Response("x"));
    offline = true;
    await expect(downloadModel()).rejects.toThrow();
    expect(cache.stored.has(old)).toBe(true);
    offline = false;
    await downloadModel();
    expect(cache.stored.has(old)).toBe(false);
    await removeModel();
    expect(await modelState()).toBe("absent");
  });
});

describe("deviceSupport", () => {
  const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
  const adapter = (features = ["shader-f16"], isFallbackAdapter = false) => ({ features: new Set(features), info: { isFallbackAdapter } });

  async function support(device: { userAgent?: string; maxTouchPoints?: number; gpu?: unknown; free?: number }, inApp = false) {
    const { userAgent = MAC, maxTouchPoints = 0, gpu = { requestAdapter: async () => adapter() }, free = 2e9 } = device;
    vi.stubGlobal("navigator", { userAgent, maxTouchPoints, gpu, storage: { persist, estimate: async () => ({ quota: free, usage: 0 }) } });
    return (await import("@/lib/transcription/support")).deviceSupport({ inApp });
  }
  const refused = (reason: string) => ({ ok: false, reason });
  const gpuWith = (value: unknown) => ({ requestAdapter: async () => value });

  it("accepts a laptop with the graphics it needs", async () => {
    expect(await support({})).toEqual({ ok: true });
  });

  it("refuses the app, phones and tablets", async () => {
    expect(await support({}, true)).toEqual(refused("app"));
    for (const userAgent of ["Android", "iPhone", "iPad"]) expect(await support({ userAgent })).toEqual(refused("phone"));
    expect(await support({ maxTouchPoints: 5 })).toEqual(refused("phone"));
  });

  it("refuses a browser without WebGPU, an adapter or the Cache API", async () => {
    expect(await support({ gpu: null })).toEqual(refused("browser"));
    expect(await support({ gpu: gpuWith(null) })).toEqual(refused("browser"));
    vi.stubGlobal("caches", undefined);
    expect(await support({})).toEqual(refused("browser"));
  });

  it("refuses graphics that fall back or lack shader-f16", async () => {
    expect(await support({ gpu: gpuWith(adapter(["shader-f16"], true)) })).toEqual(refused("graphics"));
    expect(await support({ gpu: gpuWith(adapter([])) })).toEqual(refused("graphics"));
  });

  it("asks for room only while the model isn't stored", async () => {
    expect(await support({ free: 5e8 })).toEqual(refused("storage"));
    await (await load()).downloadModel();
    expect(await support({ free: 5e8 })).toEqual({ ok: true });
  });
});
