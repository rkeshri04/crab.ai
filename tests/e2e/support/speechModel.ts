import type { Page } from "@playwright/test";

/** Fakes for the speech model: its download, the graphics card and its worker. */

const MODEL = "http://127.0.0.1:4521";
const FILES = { "config.json": "{}", "onnx/weights.bin": "x".repeat(2_000) };

/** Serves a tiny model. `fail` and `hold` apply to the larger file. */
export async function serveModel(page: Page) {
  const model = { fail: false, hold: false, requested: [] as string[] };
  await page.route(`${MODEL}/**`, async (route) => {
    const path = route.request().url().split("/turbo-q4f16-v1/")[1];
    model.requested.push(path);
    const headers = { "Access-Control-Allow-Origin": "*" };
    if (path === "manifest.json") {
      const files = Object.entries(FILES).map(([file, body]) => ({ path: file, size: body.length }));
      return route.fulfill({ headers, json: { version: "turbo-q4f16-v1", files } });
    }
    if (path === "onnx/weights.bin") {
      // Left unanswered: the page gives up on it when the download is cancelled.
      if (model.hold) return;
      if (model.fail) return route.fulfill({ headers, status: 500 });
    }
    await route.fulfill({ headers, body: FILES[path as keyof typeof FILES] });
  });
  return model;
}

/** What the fake worker does with the next piece. */
export interface FakePieces {
  fail: boolean;
  /** Left unanswered. */
  hold: boolean;
}

/**
 * A graphics card that can run the model, and a worker whose speed check takes `speedMs` and which answers
 * each piece with "Piece 1.", "Piece 2." and so on, as `setPieces` says.
 */
export async function fakeDevice(page: Page, { speedMs = 2_000, graphics = true } = {}) {
  await page.addInitScript(
    ([ms, capable]) => {
      const adapter = { features: new Set(capable ? ["shader-f16"] : []) };
      Object.defineProperty(navigator, "gpu", { configurable: true, get: () => ({ requestAdapter: async () => adapter }) });
      const pieces = { fail: false, hold: false, answered: 0 };
      Object.assign(window, { __pieces: pieces });
      const RealWorker = window.Worker;
      class FakeModel extends EventTarget {
        postMessage({ id, type }: { id: number; type: string }) {
          if (type === "transcribe" && pieces.hold) return;
          const reply =
            type === "load"
              ? { id, type: "loaded" }
              : type === "measure"
                ? { id, type: "measured", ms }
                : pieces.fail
                  ? { id, type: "failed", message: "The fake model failed." }
                  : { id, type: "text", text: `Piece ${++pieces.answered}.` };
          setTimeout(() => this.dispatchEvent(new MessageEvent("message", { data: reply })), 50);
        }
        terminate() {}
      }
      window.Worker = function (url: string | URL, options?: WorkerOptions) {
        return options?.name === "speech-model" ? new FakeModel() : new RealWorker(url, options);
      } as unknown as typeof Worker;
    },
    [speedMs, graphics] as const,
  );
}

export function setPieces(page: Page, next: Partial<FakePieces>) {
  return page.evaluate((value) => void Object.assign((window as unknown as { __pieces: FakePieces }).__pieces, value), next);
}

/** A microphone that hears a steady tone. */
export async function fakeMicrophone(page: Page) {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext();
      const tone = context.createOscillator();
      const output = context.createMediaStreamDestination();
      tone.connect(output);
      tone.start();
      return output.stream;
    };
  });
}
