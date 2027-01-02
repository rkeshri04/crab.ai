import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEngine, PIECE_LIMIT_MS } from "@/lib/transcription/engine";
import type { EngineRequest } from "@/lib/transcription/protocol";

vi.mock("@/lib/transcription/modelFiles", () => ({ modelState: async () => "complete" }));

class FakeWorker extends EventTarget {
  static last: FakeWorker;
  posted: EngineRequest[] = [];
  transferred: Transferable[] = [];
  terminated = false;
  constructor(
    _url: URL,
    readonly options: WorkerOptions,
  ) {
    super();
    FakeWorker.last = this;
  }
  postMessage(request: EngineRequest, transfer: Transferable[]) {
    this.posted.push(request);
    this.transferred.push(...transfer);
  }
  terminate() {
    this.terminated = true;
  }
  reply(data: object) {
    this.dispatchEvent(new MessageEvent("message", { data }));
  }
}

const start = () => {
  const engine = createEngine();
  return { engine, worker: FakeWorker.last };
};
const samples = () => new Float32Array(4);

describe("the speech engine", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("Worker", FakeWorker);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("names its worker and hands it one request at a time, in order", async () => {
    const { engine, worker } = start();
    expect(worker.options).toEqual({ type: "module", name: "speech-model" });
    const audio = samples();
    const first = engine.transcribe(audio, "en");
    const second = engine.transcribe(samples(), "es");
    expect(worker.posted).toHaveLength(1);
    expect(worker.transferred).toEqual([audio.buffer]);
    worker.reply({ id: worker.posted[0].id, type: "text", text: "one" });
    expect(await first).toBe("one");
    expect(worker.posted).toMatchObject([{ language: "en" }, { language: "es" }]);
    worker.reply({ id: worker.posted[1].id, type: "text", text: "two" });
    expect(await second).toBe("two");
  });

  it("loads and measures", async () => {
    const { engine, worker } = start();
    const loading = engine.load();
    await vi.advanceTimersByTimeAsync(0);
    worker.reply({ id: worker.posted[0].id, type: "loaded" });
    await loading;
    const measuring = engine.measure();
    worker.reply({ id: worker.posted[1].id, type: "measured", ms: 2150 });
    expect(await measuring).toBe(2150);
  });

  it.each([
    ["a failed request", (worker: FakeWorker) => worker.reply({ id: worker.posted[0].id, type: "failed", message: "boom" })],
    ["a dead worker", (worker: FakeWorker) => worker.dispatchEvent(new Event("error"))],
  ])("rejects everything after %s", async (_, fail) => {
    const { engine, worker } = start();
    const waiting = [engine.transcribe(samples(), "en"), engine.transcribe(samples(), "en"), engine.measure()];
    const results = Promise.allSettled(waiting);
    fail(worker);
    expect((await results).map((result) => result.status)).toEqual(["rejected", "rejected", "rejected"]);
    expect(worker.terminated).toBe(true);
    await expect(engine.transcribe(samples(), "en")).rejects.toThrow();
  });

  it("gives up on a piece after 30 s, counted from when the worker gets it", async () => {
    const { engine, worker } = start();
    const first = engine.transcribe(samples(), "en");
    const second = engine.transcribe(samples(), "en");
    const slow = expect(second).rejects.toThrow("too long");
    await vi.advanceTimersByTimeAsync(PIECE_LIMIT_MS - 1);
    worker.reply({ id: worker.posted[0].id, type: "text", text: "slow but fine" });
    await first;
    await vi.advanceTimersByTimeAsync(PIECE_LIMIT_MS - 1);
    expect(worker.terminated).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await slow;
    expect(worker.terminated).toBe(true);
  });

  it("ends the worker on dispose", async () => {
    const { engine, worker } = start();
    const waiting = expect(engine.transcribe(samples(), "en")).rejects.toThrow("closed");
    engine.dispose();
    await waiting;
    expect(worker.terminated).toBe(true);
  });
});
