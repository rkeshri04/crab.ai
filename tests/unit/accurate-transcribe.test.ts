import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Finishing } from "@/lib/recording/accurateTranscribe";
import type { LiveTranscribeOptions, SpeechProblem } from "@/lib/recording/handleLiveTranscribe";
import type { TranscriptSegment } from "@/lib/recording/transcriptBuffer";
import type { Engine } from "@/lib/transcription/engine";
import type { Piece } from "@/lib/transcription/pieces";

const RATE = 16_000;

/** A microphone that hears as long as it is open: `speak` moves the clock, and closing hands over the piece. */
const mic = {
  open: false,
  refusal: null as string | null,
  heard: 0,
  pending: 0,
  onPiece: (() => {}) as (piece: Piece) => void,
  onLost: () => {},
  speak(seconds: number) {
    vi.advanceTimersByTime(seconds * 1000);
    if (mic.open) mic.pending += seconds * RATE;
  },
  cut(silent = false) {
    if (mic.pending === 0) return;
    const start = mic.heard;
    mic.heard += mic.pending;
    mic.pending = 0;
    mic.onPiece({ samples: new Float32Array(1), start, end: mic.heard, silent });
  },
};
vi.mock("@/lib/transcription/capture", () => ({
  createCapture: ({ onPiece, onLost }: { onPiece: (piece: Piece) => void; onLost: () => void }) => {
    Object.assign(mic, { onPiece, onLost });
    return {
      open: async () => {
        if (mic.refusal) throw Object.assign(new Error("refused"), { name: mic.refusal });
        mic.open = true;
      },
      pause: () => {
        mic.open = false;
        mic.cut();
      },
      close: () => {},
    };
  },
}));

const browser = {
  options: null as LiveTranscribeOptions | null,
  calls: [] as string[],
  say(text: string) {
    browser.options!.onTextUpdate(`${browser.options!.earlier!.transcript} ${text}`.trim(), "");
  },
};
vi.mock("@/lib/recording/handleLiveTranscribe", () => ({
  MAX_RETRY_MS: 30_000,
  MIN_OUTAGE_MS: 3_000,
  handleLiveTranscribe: (options: LiveTranscribeOptions) => {
    browser.options = options;
    const call = (name: string) => async () => void browser.calls.push(name);
    return {
      stop: call("stop"),
      flush: call("flush"),
      changeLanguage: async (language: string) => void browser.calls.push(`language ${language}`),
      setMuted: async (muted: boolean) => void browser.calls.push(`muted ${muted}`),
      retry: call("retry"),
      restart: call("restart"),
      pageVisible: call("visible"),
      disconnected: call("disconnected"),
      reconnected: call("reconnected"),
      micSample: call("sample"),
    };
  },
}));

const { accurateTranscribe, MAX_WAITING_SECONDS } = await import("@/lib/recording/accurateTranscribe");

interface Request {
  language: string;
  answer: (text: string) => Promise<unknown>;
  fail: () => Promise<unknown>;
}

function fakeEngine() {
  let loaded!: { resolve: () => void; reject: (error: Error) => void };
  const requests: Request[] = [];
  const rejections: ((error: Error) => void)[] = [];
  const settle = () => vi.advanceTimersByTimeAsync(0);
  const engine = {
    load: () => new Promise<void>((resolve, reject) => {
      loaded = { resolve, reject };
      rejections.push(reject);
    }),
    transcribe: (_samples: Float32Array, language: string) =>
      new Promise<string>((resolve, reject) => {
        rejections.push(reject);
        requests.push({
          language,
          answer: (text) => (resolve(text), settle()),
          fail: () => (reject(new Error("died")), settle()),
        });
      }),
    measure: async () => 0,
    dispose: vi.fn(() => rejections.forEach((reject) => reject(new Error("closed")))),
  } satisfies Engine;
  return { engine, requests, ready: () => (loaded.resolve(), settle()), failLoad: () => (loaded.reject(new Error("no")), settle()) };
}

const saved: TranscriptSegment[] = [];
let text = "";
let problems: (SpeechProblem | null)[] = [];
let outages: [number, number][] = [];
let finishing: (Finishing | null)[] = [];
let models: string[] = [];
let listening = 0;
let start = 0;

function transcribe(extra: Partial<LiveTranscribeOptions> = {}) {
  const model = fakeEngine();
  start = Date.now();
  const session = accurateTranscribe({
    language: "en",
    engine: model.engine,
    saveSegment: async (segment) => void saved.push(segment),
    onFlush: () => {},
    onTextUpdate: (final) => (text = final),
    onProblem: (problem) => problems.push(problem),
    onListening: () => listening++,
    onOutage: (from, to) => outages.push([(from - start) / 1000, (to - start) / 1000]),
    onFinishing: (next) => finishing.push(next),
    onModel: (status) => models.push(status),
    ...extra,
  });
  return { session, ...model };
}

/** Lets promises settle without moving the clock. */
const settle = () => vi.advanceTimersByTimeAsync(0);

/** Speaks for a while and ends the piece there. */
async function piece(seconds: number) {
  mic.speak(seconds);
  mic.cut();
  await settle();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  Object.assign(mic, { open: false, refusal: null, heard: 0, pending: 0 });
  Object.assign(browser, { options: null, calls: [] });
  saved.length = 0;
  text = "";
  problems = [];
  outages = [];
  finishing = [];
  models = [];
  listening = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("starting and saving", () => {
  it("listens at once and keeps pieces until the model is loaded", async () => {
    const { requests, ready } = transcribe();
    await settle();
    expect(mic.open).toBe(true);
    expect(listening).toBe(1);
    await piece(10);
    expect(requests).toHaveLength(0);
    await ready();
    expect(models).toEqual(["loading", "ready"]);
    await requests[0].answer(" Hello. ");
    expect(saved).toEqual([{ text: "Hello.", startTime: 0, endTime: 10 }]);
    expect(text).toBe("Hello.");
  });

  it("saves pieces in the order spoken, once, and starts paragraphs by their time", async () => {
    const { session, requests, ready } = transcribe();
    await ready();
    await piece(10);
    await piece(10);
    await piece(12);
    expect(requests).toHaveLength(1);
    await requests[0].answer("one");
    await requests[1].answer("two");
    await requests[2].answer("three");
    await piece(8);
    await requests[3].answer("four");
    await session.flush();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(saved.map((s) => s.text)).toEqual(["one", "two", "three", "four"]);
    expect(text).toBe("one two three\n\nfour");
  });

  it("saves nothing for empty text or a silent piece", async () => {
    const { requests, ready } = transcribe();
    await ready();
    mic.speak(10);
    mic.cut(true);
    await piece(10);
    await requests[0].answer("  ");
    expect(requests).toHaveLength(1);
    expect(saved).toEqual([]);
  });

  it("offers text again that couldn't be saved", async () => {
    let failures = 1;
    const { requests, ready } = transcribe({
      saveSegment: async (segment) => {
        if (failures-- > 0) throw new Error("full");
        saved.push(segment);
      },
    });
    await ready();
    await piece(10);
    await requests[0].answer("one");
    expect(saved).toEqual([]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(saved.map((s) => s.text)).toEqual(["one"]);
  });

  it("continues a resumed recording's clock and text", async () => {
    const { requests, ready } = transcribe({ earlier: { seconds: 600, transcript: "before" } });
    await ready();
    await piece(10);
    await requests[0].answer("after");
    expect(saved[0]).toMatchObject({ startTime: 600, endTime: 610 });
    expect(text).toBe("before\n\nafter");
  });
});

describe("mute, sleep and the microphone", () => {
  it("ends the piece and releases the microphone while muted, and times later pieces by the clock", async () => {
    const { session, requests, ready } = transcribe();
    await ready();
    mic.speak(4);
    await session.setMuted(true);
    expect(mic.open).toBe(false);
    mic.speak(60);
    await session.setMuted(false);
    await settle();
    await piece(5);
    await requests[0].answer("one");
    await requests[1].answer("two");
    expect(saved).toEqual([
      { text: "one", startTime: 0, endTime: 4 },
      { text: "two", startTime: 64, endTime: 69 },
    ]);
    expect(outages).toEqual([]);
  });

  it("reopens after sleep, reporting no outage of its own", async () => {
    const { session, requests, ready } = transcribe();
    await ready();
    mic.speak(6);
    vi.advanceTimersByTime(100_000);
    session.restart(Date.now() - 100_000);
    await settle();
    await piece(5);
    await requests[0].answer("one");
    await requests[1].answer("two");
    expect(saved.map((s) => [s.startTime, s.endTime])).toEqual([[0, 6], [106, 111]]);
    expect(outages).toEqual([]);
  });

  it.each([
    ["NotAllowedError", "mic-blocked"],
    ["NotFoundError", "no-microphone"],
    ["NotReadableError", "failed"],
  ])("reports %s as %s", async (name, problem) => {
    mic.refusal = name;
    transcribe();
    await settle();
    expect(problems).toEqual([problem]);
  });

  it("tries an unplugged microphone again and reports what was missed", async () => {
    transcribe();
    await settle();
    mic.refusal = "NotFoundError";
    mic.open = false;
    mic.onLost();
    await vi.advanceTimersByTimeAsync(5_000);
    mic.refusal = null;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(problems).toEqual(["no-microphone", null]);
    expect(mic.open).toBe(true);
    expect(outages).toHaveLength(1);
  });

  it("passes the network and the meter to the browser only while it is in use", async () => {
    const { session, failLoad } = transcribe();
    session.micSample(true);
    session.disconnected();
    expect(browser.options).toBeNull();
    await failLoad();
    expect(browser.calls).toEqual(["disconnected"]);
    session.micSample(true);
    session.reconnected();
    expect(browser.calls).toEqual(["disconnected", "sample", "reconnected"]);
  });
});

describe("another language", () => {
  it("finishes the piece in the old one, then the browser takes over, and back", async () => {
    const { session, requests, ready } = transcribe();
    await ready();
    mic.speak(6);
    const changed = session.changeLanguage("fr");
    await settle();
    expect(browser.options).toBeNull();
    expect(requests[0].language).toBe("en");
    await requests[0].answer("one");
    await changed;
    expect(browser.options).toMatchObject({ language: "fr", earlier: { seconds: 6, transcript: "one" } });
    expect(mic.open).toBe(false);
    browser.say("deux");
    await session.changeLanguage("de");
    expect(browser.calls).toEqual(["language de"]);
    await session.changeLanguage("en");
    await settle();
    expect(browser.calls).toEqual(["language de", "stop"]);
    expect(mic.open).toBe(true);
    await piece(10);
    await requests[1].answer("three");
    expect(text).toBe("one deux\n\nthree");
    expect(models).not.toContain("fallback");
  });

  it("waits for unmuting before the browser starts", async () => {
    const { session, ready } = transcribe();
    await ready();
    await session.setMuted(true);
    await session.changeLanguage("fr");
    expect(browser.options).toBeNull();
    await session.setMuted(false);
    expect(browser.options).toMatchObject({ language: "fr" });
  });

  it("reports a long wait for the engine's text as missing", async () => {
    const { session, requests, ready } = transcribe();
    await ready();
    mic.speak(6);
    const changed = session.changeLanguage("fr");
    await vi.advanceTimersByTimeAsync(4_000);
    await requests[0].answer("one");
    await changed;
    expect(outages).toEqual([[6, 10]]);
  });
});

describe("a model that fails", () => {
  it("while loading, hands over to the browser and reports the audio that was waiting", async () => {
    const { engine, failLoad } = transcribe();
    await settle();
    await piece(10);
    mic.speak(3);
    await failLoad();
    expect(engine.dispose).toHaveBeenCalled();
    expect(mic.open).toBe(false);
    expect(models).toEqual(["loading", "fallback"]);
    expect(outages).toEqual([[0, 13]]);
    expect(browser.options).toMatchObject({ earlier: { seconds: 13, transcript: "" } });
    expect(saved).toEqual([]);
  });

  it("between pieces, keeps the saved text and reports only the piece being heard", async () => {
    const { session, requests, ready } = transcribe();
    await ready();
    await piece(10);
    await requests[0].answer("one");
    mic.speak(4);
    await piece(6);
    await requests[1].fail();
    expect(saved.map((s) => s.text)).toEqual(["one"]);
    expect(outages).toEqual([[10, 20]]);
    expect(browser.options).toMatchObject({ earlier: { seconds: 20, transcript: "one" } });
    await session.changeLanguage("fr");
    await session.changeLanguage("en");
    expect(browser.calls).toEqual(["language fr", "language en"]);
  });

  it("while muted, starts the browser only on unmuting", async () => {
    const { session, requests, ready } = transcribe();
    await ready();
    mic.speak(5);
    await session.setMuted(true);
    await requests[0].fail();
    expect(browser.options).toBeNull();
    await session.setMuted(false);
    expect(browser.options).not.toBeNull();
  });

  it(`counts as failed with over ${MAX_WAITING_SECONDS} s of audio waiting`, async () => {
    const { ready } = transcribe();
    await ready();
    for (let i = 0; i < 5; i++) await piece(12);
    expect(browser.options).toBeNull();
    await piece(12);
    expect(models).toContain("fallback");
    expect(outages).toEqual([[0, 72]]);
    expect(browser.options).not.toBeNull();
  });

  it("while stopping, ends the wait and starts no browser", async () => {
    const { session, requests, ready } = transcribe();
    await ready();
    await piece(10);
    mic.speak(5);
    const stopped = session.stop();
    await settle();
    await requests[0].fail();
    await stopped;
    expect(outages).toEqual([[0, 15]]);
    expect(browser.options).toBeNull();
    expect(finishing.at(-1)).toBeNull();
  });
});

describe("stopping", () => {
  it("cuts the last piece and waits, without a limit, until all have text", async () => {
    const { session, requests, engine, ready } = transcribe();
    await ready();
    await piece(12);
    mic.speak(8);
    let done = false;
    const stopped = session.stop().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(600_000);
    expect(done).toBe(false);
    expect(finishing.at(-1)?.secondsLeft).toBe(20);
    await requests[0].answer("one");
    expect(finishing.at(-1)?.secondsLeft).toBe(8);
    await requests[1].answer("two");
    await stopped;
    expect(saved.map((s) => s.text)).toEqual(["one", "two"]);
    expect(finishing.at(-1)).toBeNull();
    expect(engine.dispose).toHaveBeenCalled();
    expect(outages).toEqual([]);
  });

  it("drops the rest on request, and saves nothing of it", async () => {
    const { session, requests, engine, ready } = transcribe();
    await ready();
    await piece(12);
    await piece(12);
    await requests[0].answer("one");
    const stopped = session.stop();
    await settle();
    finishing.at(-1)!.skip();
    await stopped;
    await requests[1].answer("late");
    expect(saved.map((s) => s.text)).toEqual(["one"]);
    expect(engine.dispose).toHaveBeenCalled();
    expect(models).not.toContain("fallback");
    expect(outages).toEqual([]);
  });

  it("with nothing said, disposes the engine still loading", async () => {
    const { session, engine } = transcribe();
    await settle();
    await session.stop();
    await settle();
    expect(engine.dispose).toHaveBeenCalled();
    expect(models).toEqual(["loading"]);
  });

  it("stops the browser once it has taken over, and disposes the engine", async () => {
    const { session, engine, failLoad } = transcribe();
    await failLoad();
    await session.stop();
    expect(browser.calls).toContain("stop");
    expect(engine.dispose).toHaveBeenCalled();
  });
});
