// The microphone as pieces for the speech model. The audio stays in memory: nothing is stored or sent anywhere.
import { createPieceCutter, type Piece } from "./pieces";
import { createResampler } from "./resample";

const WORKLET_URL = "/worklets/capture.js";

export interface Capture {
  /** Starts listening, unless already doing so. Rejects, as `getUserMedia` does, if the microphone can't be used. */
  open(): Promise<void>;
  /** Ends the current piece and releases the microphone until the next open(). */
  pause(): void;
  /** As pause(), for good. */
  close(): void;
}

/** A piece's `start` and `end` count the samples heard since the first open(), not the time spent paused. */
export function createCapture({ onPiece, onLost }: { onPiece(piece: Piece): void; onLost(): void }): Capture {
  const cutter = createPieceCutter();
  let release: (() => void) | null = null;
  let opening: Promise<void> | null = null;
  /** Goes up with each pause, so that a microphone still on its way is let go. */
  let generation = 0;
  let closed = false;

  async function listen(wanted: number) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const stopTracks = () => stream.getTracks().forEach((track) => track.stop());
    let context: AudioContext | undefined;
    const discard = () => {
      stopTracks();
      void context?.close().catch((error: unknown) => console.warn("Couldn't close the microphone.", error));
    };
    try {
      if (wanted !== generation) return discard();
      // At the microphone's own rate: some browsers refuse to connect one of another rate.
      context = new AudioContext();
      await context.audioWorklet.addModule(WORKLET_URL);
      if (wanted !== generation) return discard();

      // No outputs, so nothing is played back. Several channels are mixed into one.
      const node = new AudioWorkletNode(context, "crab-capture", { numberOfOutputs: 0, channelCount: 1, channelCountMode: "explicit" });
      const resampler = createResampler(context.sampleRate);
      node.port.onmessage = (event: MessageEvent<Float32Array>) => cutter.push(resampler.push(event.data)).forEach(onPiece);
      context.createMediaStreamSource(stream).connect(node);

      // Browsers may start a context suspended, or suspend it at any time.
      const resume = () => {
        if (context!.state === "running" || context!.state === "closed") return;
        void context!.resume().catch((error: unknown) => console.warn("Couldn't resume the microphone.", error));
      };
      context.onstatechange = resume;
      resume();

      release = () => {
        release = null;
        node.port.onmessage = null;
        context!.onstatechange = null;
        discard();
        [...cutter.push(resampler.flush()), ...cutter.flush()].forEach(onPiece);
      };
      // The device was unplugged or taken away; the next open() finds another.
      stream.getTracks().forEach((track) =>
        track.addEventListener("ended", () => {
          if (wanted !== generation || !release) return;
          release();
          onLost();
        }),
      );
    } catch (error) {
      discard();
      throw error;
    }
  }

  function pause() {
    generation++;
    opening = null;
    release?.();
  }

  return {
    open() {
      if (closed || release) return Promise.resolve();
      if (opening) return opening;
      const attempt: Promise<void> = listen(generation).finally(() => {
        if (opening === attempt) opening = null;
      });
      opening = attempt;
      return attempt;
    },
    pause,
    close() {
      closed = true;
      pause();
    },
  };
}
