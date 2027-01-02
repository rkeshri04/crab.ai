// Cuts 16 kHz samples, as they arrive, into the pieces the speech model transcribes. Pieces don't overlap
// and together are the whole input. A cut is made where it is quietest, so that no word is split. A piece isn't
// ended at a short pause: in a noisy room that cut through words and made the text much worse.
import { MIN_SPEECH_LEVEL } from "@/lib/recording/micLevel";

const SAMPLE_RATE = 16_000;
const ms = (milliseconds: number) => (SAMPLE_RATE * milliseconds) / 1000;

const SHORTEST = ms(5_000);
const LONGEST = ms(12_000);
/** What is judged as near-silent or not, and the stretch a cut is put in the middle of. */
const WINDOW = ms(200);
/** How far the quietest window is moved at a time. */
const STEP = ms(50);

export interface Piece {
  samples: Float32Array;
  /** In samples since the first one pushed. */
  start: number;
  end: number;
  /**
   * True if no part of it is loud enough to be speech, so that it needn't be transcribed. Not judged against the
   * room's noise: in a noisy room that skipped pieces with speech in them.
   */
  silent: boolean;
}

/** Where the middle of the quietest window between the shortest and longest length is. */
function quietestCut(samples: Float32Array) {
  let best = { at: SHORTEST + WINDOW / 2, energy: Infinity };
  for (let from = SHORTEST; from + WINDOW <= LONGEST; from += STEP) {
    let energy = 0;
    for (let i = from; i < from + WINDOW; i++) energy += samples[i] * samples[i];
    if (energy < best.energy) best = { at: from + WINDOW / 2, energy };
  }
  return best.at;
}

export function createPieceCutter() {
  /** The samples not yet cut off; `start` is where the first of them is in the input. */
  const held = new Float32Array(LONGEST);
  let length = 0;
  let start = 0;
  let windowSquares = 0;
  let windowLength = 0;
  /** Where the windows that aren't near-silent end. */
  let loud: number[] = [];

  /** Judges the window that ends here, which may be shorter at the very end. */
  function judge() {
    if (Math.sqrt(windowSquares / windowLength) >= MIN_SPEECH_LEVEL) loud.push(start + length);
    windowSquares = 0;
    windowLength = 0;
  }

  function cut(at: number): Piece {
    const end = start + at;
    const piece = {
      samples: held.slice(0, at),
      start,
      end,
      silent: !loud.some((windowEnd) => windowEnd > start && windowEnd - WINDOW < end),
    };
    held.copyWithin(0, at, length);
    length -= at;
    start = end;
    loud = loud.filter((windowEnd) => windowEnd > end);
    return piece;
  }

  return {
    push(samples: Float32Array): Piece[] {
      const pieces: Piece[] = [];
      for (const sample of samples) {
        held[length++] = sample;
        windowSquares += sample * sample;
        if (++windowLength === WINDOW) judge();
        if (length === LONGEST) pieces.push(cut(quietestCut(held)));
      }
      return pieces;
    },
    /** Returns what is left as the last piece, which may be shorter than the others. */
    flush(): Piece[] {
      if (windowLength > 0) judge();
      return length > 0 ? [cut(length)] : [];
    },
  };
}
