// The page's side of the speech model: starts its worker and hands it one request at a time.
import { modelState } from "./modelFiles";
import type { EngineLanguage, EngineReply, EngineRequest } from "./protocol";

/** A piece of at most 12 s that takes this long has failed. */
export const PIECE_LIMIT_MS = 30_000;
/** Loading and the speed check do much more work than one piece. */
export const LOAD_LIMIT_MS = 120_000;

export interface Engine {
  /** Loads the stored model into the graphics card. Rejects if it isn't wholly stored. */
  load(): Promise<void>;
  /** Transcribes 16 kHz mono samples. Takes their buffer: the array is empty afterwards. */
  transcribe(samples: Float32Array, language: EngineLanguage): Promise<string>;
  /** Runs the speed check and returns its milliseconds. */
  measure(): Promise<number>;
  /** Ends the worker, which is the only way to give the model's memory back. */
  dispose(): void;
}

type Message = EngineRequest extends infer Request ? (Request extends EngineRequest ? Omit<Request, "id"> : never) : never;

interface Waiting {
  request: EngineRequest;
  limit: number;
  resolve(reply: EngineReply): void;
  reject(error: Error): void;
}

/**
 * After any failure the engine is over: its worker is ended and every request, waiting or later, is rejected
 * with the same error. Make a new one to try again.
 */
export function createEngine(): Engine {
  const worker = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module", name: "speech-model" });
  /** The first is the one the worker has. */
  const queue: Waiting[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let over: Error | null = null;
  let lastId = 0;

  function end(error: Error) {
    if (over) return;
    over = error;
    clearTimeout(timer);
    worker.terminate();
    queue.splice(0).forEach((waiting) => waiting.reject(error));
  }

  function sendNext() {
    const next = queue[0];
    if (!next) return;
    // The limit starts when the worker gets the request, not while it waits its turn.
    timer = setTimeout(() => end(new Error("The speech model took too long.")), next.limit);
    try {
      worker.postMessage(next.request, next.request.type === "transcribe" ? [next.request.samples.buffer] : []);
    } catch (error) {
      end(error instanceof Error ? error : new Error(String(error)));
    }
  }

  worker.addEventListener("message", ({ data }: MessageEvent<EngineReply>) => {
    if (data.id !== queue[0]?.request.id) return;
    if (data.type === "failed") return end(new Error(data.message));
    clearTimeout(timer);
    queue.shift()!.resolve(data);
    sendNext();
  });
  worker.addEventListener("error", (event) => end(new Error(event.message || "The speech model stopped.")));
  worker.addEventListener("messageerror", () => end(new Error("Couldn't read the speech model's answer.")));

  function ask<Type extends EngineReply["type"]>(message: Message, type: Type, limit: number): Promise<Extract<EngineReply, { type: Type }>> {
    if (over) return Promise.reject(over);
    return new Promise((resolve, reject) => {
      queue.push({
        request: { ...message, id: ++lastId },
        limit,
        resolve: (reply) => {
          if (reply.type === type) resolve(reply as Extract<EngineReply, { type: Type }>);
          else reject(new Error(`The speech model answered "${reply.type}" instead of "${type}".`));
        },
        reject,
      });
      if (queue.length === 1) sendNext();
    });
  }

  return {
    async load() {
      if ((await modelState()) !== "complete") throw new Error("The speech model isn't stored on this computer.");
      await ask({ type: "load" }, "loaded", LOAD_LIMIT_MS);
    },
    transcribe: async (samples, language) => (await ask({ type: "transcribe", samples, language }, "text", PIECE_LIMIT_MS)).text,
    measure: async () => (await ask({ type: "measure" }, "measured", LOAD_LIMIT_MS)).ms,
    dispose: () => end(new Error("The speech model was closed.")),
  };
}
