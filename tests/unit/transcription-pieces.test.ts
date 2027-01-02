import { describe, expect, it } from "vitest";
import { createPieceCutter, type Piece } from "@/lib/transcription/pieces";
import { normalize, wordErrorRate } from "../transcription-eval/score";

const RATE = 16_000;
const tone = (seconds: number, level = 0.3) => Float32Array.from({ length: seconds * RATE }, (_, i) => level * Math.sin(i / 5));
/** A quiet room. */
const room = () => tone(1, 0.002);
const join = (...parts: Float32Array[]) => {
  const all = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
  parts.reduce((at, part) => (all.set(part, at), at + part.length), 0);
  return all;
};

function cut(samples: Float32Array, chunk = samples.length) {
  const cutter = createPieceCutter();
  const pieces: Piece[] = [];
  for (let at = 0; at < samples.length; at += chunk) pieces.push(...cutter.push(samples.subarray(at, at + chunk)));
  return [...pieces, ...cutter.flush()];
}
const seconds = (pieces: Piece[]) => pieces.map((piece) => +(piece.samples.length / RATE).toFixed(2));

describe("cutting into pieces", () => {
  const talk = join(room(), tone(6), tone(1, 0), tone(9));

  it("gives every sample to exactly one piece, whatever the chunk sizes", () => {
    const pieces = cut(talk, 128);
    expect(join(...pieces.map((piece) => piece.samples))).toEqual(talk);
    expect(pieces.every((piece, i) => piece.start === (pieces[i - 1]?.end ?? 0))).toBe(true);
    expect(seconds(cut(talk, 44_100))).toEqual(seconds(pieces));
  });

  it("doesn't end a piece early at a short pause", () => {
    expect(cut(talk)[0].samples.length / RATE).toBeGreaterThanOrEqual(7);
    expect(cut(join(room(), tone(1), tone(2, 0), tone(3)))).toHaveLength(1);
  });

  it("never exceeds 12 s, and cuts at the quietest moment", () => {
    const dip = join(room(), tone(8), tone(0.25, 0.005), tone(5));
    const [first] = cut(dip);
    expect(first.samples.length / RATE).toBeGreaterThan(9);
    expect(first.samples.length / RATE).toBeLessThan(9.25);
    expect(cut(join(room(), tone(39))).every((piece) => piece.samples.length <= 12 * RATE && (piece.end === 40 * RATE || piece.samples.length >= 5 * RATE))).toBe(true);
  });

  it("cuts 10 minutes of noise without a pause, losing nothing", () => {
    let seed = 1;
    const noise = Float32Array.from({ length: 600 * RATE }, () => ((seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647 - 0.5) * 0.3);
    const pieces = cut(noise, 4096);
    expect(pieces.at(-1)!.end).toBe(noise.length);
    expect(pieces.slice(0, -1).every((piece) => piece.samples.length >= 5 * RATE && piece.samples.length <= 12 * RATE)).toBe(true);
    expect(pieces.some((piece) => piece.silent)).toBe(false);
  });

  it("marks only near-silent pieces as silent, however noisy the room", () => {
    expect(cut(tone(20, 0.005)).every((piece) => piece.silent)).toBe(true);
    // Sound that never stands out from its surroundings is still transcribed.
    expect(cut(tone(20, 0.05)).some((piece) => piece.silent)).toBe(false);
    expect(cut(join(tone(1, 0), tone(0.2, 0.05), tone(1, 0))).map((piece) => piece.silent)).toEqual([false]);
    expect(seconds(cut(tone(0.1)))).toEqual([0.1]);
  });
});

describe("word errors", () => {
  it("writes both texts the same way before comparing", () => {
    expect(normalize("OK, um, one hundred and fifty — non-equilibrium: 1,000 and ten to the minus five.")).toEqual(
      "okay 150 nonequilibrium 1000 and 10 to the negative fifth".split(" "),
    );
    expect(normalize("10^-5")).toEqual(normalize("ten to the negative 5th"));
  });

  it("counts substitutions, insertions and deletions over the reference", () => {
    expect(wordErrorRate("a b c d", "a x c d e")).toBe(0.5);
    expect(wordErrorRate("a b", "a b")).toBe(0);
  });
});
