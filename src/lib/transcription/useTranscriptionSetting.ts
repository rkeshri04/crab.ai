// Connects the Transcription setting to the stored model and the engine.
import { useCallback, useEffect, useRef, useState } from "react";
import { publicEnv } from "@/lib/env";
import { createEngine } from "./engine";
import { downloadModel, ModelDownloadError, modelState, removeModel } from "./modelFiles";
import { prefersAccurate, storeAccuratePreference } from "./preference";
import { checkedState, initialState, preferenceFor, type SettingState } from "./setting";
import { deviceSupport } from "./support";

/** Held while the model is downloaded, checked or removed, so that two tabs don't do it at once. */
const LOCK = "crab-speech-model";

const DOWNLOADING: SettingState = { status: "downloading", loaded: 0, total: 0 };

/** Loads the model, times it and gives its memory back. */
async function speedCheck(signal: AbortSignal) {
  signal.throwIfAborted();
  const engine = createEngine();
  const stop = () => engine.dispose();
  signal.addEventListener("abort", stop);
  try {
    await engine.load();
    return await engine.measure();
  } finally {
    signal.removeEventListener("abort", stop);
    engine.dispose();
  }
}

/** The setting's state and what can be done with it. The state is null until known, and "hidden" where the setting isn't shown. */
export function useTranscriptionSetting(inApp: boolean) {
  const [state, setState] = useState<SettingState | "hidden" | null>(publicEnv.NEXT_PUBLIC_SPEECH_MODEL_URL ? null : "hidden");
  /** The download or check under way. */
  const job = useRef<AbortController | null>(null);

  const show = useCallback((next: SettingState) => {
    const preference = preferenceFor(next);
    if (preference !== null) storeAccuratePreference(preference);
    setState(next);
  }, []);

  useEffect(() => {
    if (!publicEnv.NEXT_PUBLIC_SPEECH_MODEL_URL) return;
    let left = false;
    void (async () => {
      let next: SettingState | "hidden";
      try {
        const support = await deviceSupport({ inApp });
        next = initialState(support, prefersAccurate(), support.ok ? await modelState() : "absent");
      } catch (error) {
        // Some private windows have a Cache API that refuses to open.
        console.error("Couldn't check for the speech model", error);
        next = { status: "unsupported", reason: "browser" };
      }
      if (left) return;
      if (next === "hidden") setState(next);
      else show(next);
    })();
    return () => {
      left = true;
      job.current?.abort();
    };
  }, [inApp, show]);

  const cancelJob = () => job.current?.abort();

  /** Downloads what is missing, then checks the speed. */
  const prepare = async (first: SettingState) => {
    cancelJob();
    const controller = new AbortController();
    job.current = controller;
    const { signal } = controller;
    show(first);
    try {
      await navigator.locks.request(LOCK, { signal }, async () => {
        if ((await modelState()) !== "complete") {
          signal.throwIfAborted();
          show(DOWNLOADING);
          await downloadModel({
            signal,
            onProgress: (loaded, total) => {
              if (!signal.aborted) show({ status: "downloading", loaded, total });
            },
          });
        }
        signal.throwIfAborted();
        show({ status: "checking" });
        const ms = await speedCheck(signal);
        signal.throwIfAborted();
        show(checkedState(ms));
      });
    } catch (error) {
      if (signal.aborted) return;
      console.error("Couldn't get the speech model ready", error);
      show({ status: "failed", problem: error instanceof ModelDownloadError ? error.problem : "start" });
    }
  };

  return {
    state,
    choose(accurate: boolean) {
      if (accurate) void prepare({ status: "checking" });
      else show({ status: "default" });
    },
    download: () => void prepare(DOWNLOADING),
    checkAgain: () => void prepare({ status: "checking" }),
    retry: () => void prepare(state !== "hidden" && state?.status === "failed" && state.problem === "start" ? { status: "checking" } : DOWNLOADING),
    cancel() {
      cancelJob();
      show({ status: "absent" });
    },
    async remove() {
      cancelJob();
      await navigator.locks.request(LOCK, removeModel);
      show({ status: "absent" });
    },
  };
}
