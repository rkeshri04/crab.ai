import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCapture } from "@/lib/transcription/capture";
import type { Piece } from "@/lib/transcription/pieces";

class Track extends EventTarget {
  stop = vi.fn();
}
let tracks: Track[];
let port: { onmessage: ((event: { data: Float32Array }) => void) | null };
const getUserMedia = vi.fn();

beforeEach(() => {
  tracks = [];
  getUserMedia.mockReset().mockImplementation(async () => {
    const track = new Track();
    tracks.push(track);
    return { getTracks: () => [track] };
  });
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  vi.stubGlobal(
    "AudioContext",
    class {
      sampleRate = 48_000;
      state = "running";
      audioWorklet = { addModule: async () => {} };
      createMediaStreamSource = () => ({ connect: () => {} });
      close = async () => {};
    },
  );
  vi.stubGlobal(
    "AudioWorkletNode",
    class {
      port = (port = { onmessage: null });
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

function capture() {
  const pieces: Piece[] = [];
  const onLost = vi.fn();
  return { pieces, onLost, capture: createCapture({ onPiece: (piece) => pieces.push(piece), onLost }) };
}
const hear = (seconds: number) => port.onmessage?.({ data: new Float32Array(48_000 * seconds).fill(0.1) });

describe("capturing the microphone", () => {
  it("ends the piece on pause, and counts on after opening again", async () => {
    const { capture: mic, pieces } = capture();
    await mic.open();
    hear(2);
    mic.pause();
    expect(tracks[0].stop).toHaveBeenCalled();
    await mic.open();
    hear(1);
    mic.close();
    expect(pieces.map(({ start, end }) => [start, end])).toEqual([
      [0, 32_000],
      [32_000, 48_000],
    ]);
    await mic.open();
    expect(tracks).toHaveLength(2);
  });

  it("opens one microphone, and lets it go if paused while it was on its way", async () => {
    const { capture: mic } = capture();
    const first = mic.open();
    expect(mic.open()).toBe(first);
    mic.pause();
    await first;
    expect(tracks[0].stop).toHaveBeenCalled();
    await mic.open();
    expect(tracks).toHaveLength(2);
    expect(tracks[1].stop).not.toHaveBeenCalled();
  });

  it("reports an unplugged microphone after its last piece, and can open another", async () => {
    const { capture: mic, pieces, onLost } = capture();
    await mic.open();
    hear(1);
    tracks[0].dispatchEvent(new Event("ended"));
    expect(pieces).toHaveLength(1);
    expect(onLost).toHaveBeenCalledOnce();
    await mic.open();
    expect(tracks).toHaveLength(2);
  });

  it("passes on why the microphone can't be used, and tries again next time", async () => {
    const { capture: mic } = capture();
    getUserMedia.mockRejectedValueOnce(new DOMException("no", "NotAllowedError"));
    await expect(mic.open()).rejects.toThrow("no");
    await mic.open();
    expect(tracks).toHaveLength(1);
  });
});
