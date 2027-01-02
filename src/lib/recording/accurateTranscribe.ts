// Live transcription with the speech model on this laptop. The microphone is cut into pieces, which wait in
// memory until the model has their text; each is saved once. Where the model can't go on, or doesn't offer
// the language, the browser's recognition (handleLiveTranscribe.ts) takes over.

import { startsParagraph } from "@/lib/transcript";
import { createCapture } from "@/lib/transcription/capture";
import type { Engine } from "@/lib/transcription/engine";
import { offersAccurate } from "@/lib/transcription/preference";
import type { Piece } from "@/lib/transcription/pieces";
import type { EngineLanguage } from "@/lib/transcription/protocol";
import {
  handleLiveTranscribe,
  MAX_RETRY_MS,
  MIN_OUTAGE_MS,
  type LiveLanguage,
  type LiveTranscribeOptions,
  type LiveTranscribeSession,
  type SpeechProblem,
} from "./handleLiveTranscribe";
import { elapsedSeconds, type TranscriptSegment } from "./transcriptBuffer";

/** With more audio than this waiting, the model isn't keeping up. */
export const MAX_WAITING_SECONDS = 60;
const FLUSH_INTERVAL_MS = 5_000;
const FIRST_RETRY_MS = 1_000;
const SAMPLES_PER_MS = 16;

export type ModelStatus = "loading" | "ready" | "fallback";

/** The audio still to be transcribed after Stop & Save. */
export interface Finishing {
  secondsLeft: number;
  /** Drops that audio, so that stopping finishes at once. */
  skip: () => void;
}

export interface AccurateTranscribeOptions extends LiveTranscribeOptions {
  engine: Engine;
  onFinishing: (finishing: Finishing | null) => void;
  /** The model is loading or ready, or has stopped working and the browser is used from now on. */
  onModel?: (status: ModelStatus) => void;
}

interface WaitingPiece {
  samples: Float32Array;
  /** Kept apart, as the engine takes the samples. */
  seconds: number;
  fromMs: number;
  toMs: number;
  language: EngineLanguage;
}

/** Starts listening. Never null, unlike the browser's recognition. */
export function accurateTranscribe(options: AccurateTranscribeOptions): LiveTranscribeSession {
  const { engine, onFinishing, onModel, ...browserOptions } = options;
  const { saveSegment, onFlush, onTextUpdate, onProblem, onListening, onOutage, onEngine } = browserOptions;

  const startMs = Date.now() - (options.earlier?.seconds ?? 0) * 1000;
  let language: LiveLanguage = options.language;
  let transcript = options.earlier?.transcript ?? "";
  let paragraphStart: number | null = null;

  let muted = false;
  /** A language change is under way, so nothing else may start listening. */
  let held = false;
  let stopped = false;
  /** The engine failed, and isn't used again. */
  let broken = false;
  /** The engine is being disposed on purpose, so its rejections mean nothing. */
  let ended = false;
  let offline = false;
  /** The browser's recognition, while it is in use. */
  let fallback: LiveTranscribeSession | null = null;

  let mic: "closed" | "opening" | "open" = "closed";
  /** Goes up with each release, so that a microphone that arrives late is ignored. */
  let attempt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let problem: SpeechProblem | null = null;
  let lostSince: number | null = null;

  /** A piece's place counts samples heard; this ties one such place to the clock, anew each time listening starts. */
  let anchor = { sample: 0, ms: Date.now() };
  let heardSamples = 0;

  const waiting: WaitingPiece[] = [];
  let transcribing = false;
  let drainedListeners: (() => void)[] = [];
  const unsaved: TranscriptSegment[] = [];
  let saving: Promise<void> = Promise.resolve();

  const capture = createCapture({ onPiece, onLost: microphoneLost });

  const usesEngine = () => !broken && offersAccurate(language);
  const waitingSeconds = () => waiting.reduce((sum, piece) => sum + piece.seconds, 0);

  function setProblem(next: SpeechProblem | null) {
    if (next && !muted && !held) lostSince ??= Date.now();
    if (next === problem) return;
    problem = next;
    onProblem(next);
  }

  function endOutage(atMs: number) {
    if (lostSince === null) return;
    if (atMs - lostSince >= MIN_OUTAGE_MS) onOutage?.(lostSince, atMs);
    lostSince = null;
  }

  function retryLater() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => void listen(), Math.min(MAX_RETRY_MS, FIRST_RETRY_MS * 2 ** failures++));
  }

  async function listen() {
    if (mic !== "closed" || muted || held || stopped || !usesEngine()) return;
    clearTimeout(retryTimer);
    mic = "opening";
    const mine = ++attempt;
    try {
      await capture.open();
    } catch (error) {
      if (mine !== attempt) return;
      mic = "closed";
      console.warn("Couldn't open the microphone", error);
      const name = (error as DOMException).name;
      setProblem(name === "NotAllowedError" || name === "SecurityError" ? "mic-blocked" : name === "NotFoundError" ? "no-microphone" : "failed");
      if (problem !== "mic-blocked") retryLater(); // only the user can unblock it
      return;
    }
    if (mine !== attempt) return;
    mic = "open";
    anchor = { sample: heardSamples, ms: Date.now() };
    failures = 0;
    setProblem(null);
    endOutage(Date.now());
    onListening?.();
  }

  /** Releases the microphone; the piece being heard is handed over before this returns. */
  function release() {
    attempt++;
    mic = "closed";
    clearTimeout(retryTimer);
    capture.pause();
  }

  function microphoneLost() {
    attempt++;
    mic = "closed";
    setProblem("no-microphone");
    retryLater();
  }

  function onPiece(piece: Piece) {
    heardSamples = piece.end;
    if (piece.silent) return;
    const clock = (sample: number) => anchor.ms + (sample - anchor.sample) / SAMPLES_PER_MS;
    waiting.push({
      samples: piece.samples,
      seconds: (piece.end - piece.start) / (SAMPLES_PER_MS * 1000),
      fromMs: clock(piece.start),
      toMs: clock(piece.end),
      language: language as EngineLanguage, // only offered languages are listened to
    });
    if (broken) return;
    // Once stopped, or while changing over, there is no limit: nothing more is added.
    if (!stopped && !held && waitingSeconds() > MAX_WAITING_SECONDS) fail(new Error("The speech model fell too far behind."));
    else void transcribeWaiting();
  }

  function drained() {
    return waiting.length === 0 ? Promise.resolve() : new Promise<void>((resolve) => drainedListeners.push(resolve));
  }

  function announceDrained() {
    drainedListeners.forEach((resolve) => resolve());
    drainedListeners = [];
  }

  function reportFinishing() {
    if (stopped && !ended && waiting.length > 0) onFinishing({ secondsLeft: Math.ceil(waitingSeconds()), skip });
  }

  function skip() {
    ended = true;
    waiting.length = 0;
    engine.dispose();
    onFinishing(null);
    announceDrained();
  }

  /** One piece at a time, so that they are saved in the order spoken. */
  async function transcribeWaiting() {
    if (transcribing) return;
    transcribing = true;
    while (!broken && waiting.length > 0) {
      const piece = waiting[0];
      let text: string;
      try {
        await loaded;
        text = (await engine.transcribe(piece.samples, piece.language)).trim();
      } catch (error) {
        if (waiting[0] === piece) fail(error);
        break;
      }
      if (waiting[0] !== piece) break; // dropped meanwhile
      waiting.shift();
      if (text) await keep(piece, text);
      reportFinishing();
    }
    transcribing = false;
    if (waiting.length === 0) announceDrained();
  }

  async function keep(piece: WaitingPiece, text: string) {
    const startTime = elapsedSeconds(startMs, piece.fromMs);
    const newParagraph = startsParagraph(startTime, paragraphStart);
    if (newParagraph) paragraphStart = startTime;
    transcript = [transcript, text].filter(Boolean).join(newParagraph ? "\n\n" : " ");
    unsaved.push({ text, startTime, endTime: elapsedSeconds(startMs, piece.toMs) });
    await save();
    // The browser may have taken over meanwhile, and shows the text itself.
    if (!fallback) onTextUpdate(transcript, "");
  }

  function save() {
    saving = saving.then(async () => {
      while (unsaved.length > 0) {
        try {
          await saveSegment(unsaved[0]);
        } catch (error) {
          console.warn("Failed to save the transcript", error);
          return; // offered again on the next flush
        }
        unsaved.shift();
      }
    });
    return saving;
  }

  /** The engine is over: what was waiting for it is lost, and the browser goes on. */
  function fail(error: unknown) {
    if (broken || ended) return;
    broken = true;
    console.warn("The speech model stopped working", error);
    release();
    const lost = waiting.splice(0);
    engine.dispose();
    if (lost.length > 0) onOutage?.(lost[0].fromMs, lost[lost.length - 1].toMs);
    onFinishing(null);
    announceDrained();
    if (stopped) return;
    onModel?.("fallback");
    if (!held) startFallback();
  }

  /** Not while muted: a new recognizer starts listening at once. */
  function startFallback() {
    if (fallback || muted || stopped) return;
    setProblem(null);
    endOutage(Date.now());
    fallback = handleLiveTranscribe({
      ...browserOptions,
      language,
      earlier: { seconds: elapsedSeconds(startMs, Date.now()), transcript },
      onTextUpdate: (final, interim) => {
        transcript = final;
        onTextUpdate(final, interim);
      },
    });
    if (!fallback) setProblem("failed");
    else if (offline) fallback.disconnected();
  }

  /** Listens with whichever transcribes this language now. */
  function resume() {
    if (muted || held || stopped) return;
    if (usesEngine()) void listen();
    else startFallback();
  }

  let transitions: Promise<void> = Promise.resolve();

  const changeLanguage = (next: LiveLanguage) => {
    transitions = transitions
      .then(async () => {
        if (stopped) return;
        const toEngine = !broken && offersAccurate(next);
        if (fallback) {
          if (!toEngine) {
            language = next;
            return fallback.changeLanguage(next);
          }
          held = true;
          await fallback.stop();
          fallback = null;
          held = false;
          onEngine?.(false);
          onProblem(null);
          paragraphStart = null;
          language = next;
          return resume();
        }
        if (toEngine || broken) {
          release(); // the current piece ends in the old language
          language = next;
          return resume();
        }
        // The browser starts only once the engine's text is in, which keeps it in order.
        held = true;
        const since = Date.now();
        release();
        await drained();
        await save();
        held = false;
        if (stopped) return;
        language = next;
        resume();
        if (!muted && Date.now() - since >= MIN_OUTAGE_MS) onOutage?.(since, Date.now());
      })
      .catch((error: unknown) => console.warn("Speech recognition didn't change cleanly", error));
    return transitions;
  };

  const setMuted = (next: boolean) => {
    muted = next;
    if (fallback) return fallback.setMuted(next);
    if (!next) {
      resume();
      return Promise.resolve();
    }
    release();
    endOutage(Date.now());
    setProblem(null);
    return save();
  };

  function flush() {
    return save().then(() => (fallback ? fallback.flush() : onFlush()));
  }

  let stopping: Promise<void> | null = null;
  const stop = () =>
    (stopping ??= (async () => {
      stopped = true;
      clearInterval(flushIntervalId);
      endOutage(Date.now());
      release();
      reportFinishing();
      await drained();
      onFinishing(null);
      await transitions;
      await fallback?.stop();
      await save();
      if (!fallback) onFlush();
      ended = true;
      engine.dispose();
    })());

  onModel?.("loading");
  const loaded = engine.load();
  loaded.then(() => {
    if (!broken && !ended) onModel?.("ready");
  }, fail);

  // The browser's recognition flushes itself.
  const flushIntervalId = setInterval(() => void (fallback ? save() : flush()), FLUSH_INTERVAL_MS);
  void listen();

  return {
    stop,
    changeLanguage,
    setMuted,
    flush,
    retry() {
      if (fallback) return fallback.retry();
      failures = 0;
      resume();
    },
    disconnected() {
      offline = true;
      fallback?.disconnected();
    },
    reconnected() {
      offline = false;
      fallback?.reconnected();
    },
    restart(heardUntilMs) {
      if (held || stopped) return;
      if (fallback) return fallback.restart(heardUntilMs);
      endOutage(heardUntilMs); // the sleep is reported on its own
      release();
      resume();
    },
    pageVisible(visible) {
      if (fallback) return fallback.pageVisible(visible);
      if (visible) resume();
    },
    micSample: (speech) => fallback?.micSample(speech),
  };
}
