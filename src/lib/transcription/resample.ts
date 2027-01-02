// Turns samples of any whole rate into the 16 kHz the speech model takes, as they arrive. Each output sample
// is a windowed-sinc average of the input around it, which also removes what 16 kHz can't hold.

const OUTPUT_RATE = 16_000;
/** Input samples weighed on each side of an output sample. */
const HALF = 80;
/** Where the low-pass filter cuts, as a share of the highest pitch the lower of the two rates can hold. */
const PASSBAND = 0.9;

/** The weights for an output sample that lies `fraction` of the way from one input sample to the next. */
function weights(fraction: number, cutoff: number) {
  const taps = new Float32Array(2 * HALF);
  let sum = 0;
  for (let i = 0; i < taps.length; i++) {
    const distance = i - HALF + 1 - fraction;
    const angle = 2 * Math.PI * cutoff * distance;
    const sinc = angle === 0 ? 1 : Math.sin(angle) / angle;
    // Blackman window.
    const window = 0.42 + 0.5 * Math.cos((Math.PI * distance) / HALF) + 0.08 * Math.cos((2 * Math.PI * distance) / HALF);
    taps[i] = sinc * window;
    sum += taps[i];
  }
  // Keeps the level as it was.
  return taps.map((tap) => tap / sum);
}

export function createResampler(inputRate: number) {
  const cutoff = 0.5 * PASSBAND * Math.min(1, OUTPUT_RATE / inputRate);
  /** Only a few positions between two input samples ever occur, so their weights are kept. */
  const kept = new Map<number, Float32Array>();
  /** The input still needed. It starts with silence, standing for what came before the first sample. */
  let held = new Float32Array(HALF - 1);
  /** Where `held` starts in the input. */
  let offset = 1 - HALF;
  let received = 0;
  /** The next output sample. */
  let next = 0;

  /** Returns the output samples before input position `end` for which all input is there. */
  function drain(end: number) {
    const out: number[] = [];
    for (;;) {
      // Whole numbers, so that the result doesn't depend on how the input was split.
      const position = next * inputRate;
      const index = Math.floor(position / OUTPUT_RATE);
      if (index >= end || index + HALF >= offset + held.length) break;
      const phase = position % OUTPUT_RATE;
      let taps = kept.get(phase);
      if (!taps) kept.set(phase, (taps = weights(phase / OUTPUT_RATE, cutoff)));
      const from = index - HALF + 1 - offset;
      let value = 0;
      for (let i = 0; i < taps.length; i++) value += taps[i] * held[from + i];
      out.push(value);
      next++;
    }
    const used = Math.max(0, Math.floor((next * inputRate) / OUTPUT_RATE) - HALF + 1 - offset);
    held = held.slice(used);
    offset += used;
    return Float32Array.from(out);
  }

  function hold(samples: Float32Array) {
    const joined = new Float32Array(held.length + samples.length);
    joined.set(held);
    joined.set(samples, held.length);
    held = joined;
  }

  return {
    push(samples: Float32Array): Float32Array {
      if (inputRate === OUTPUT_RATE) return samples.slice();
      received += samples.length;
      hold(samples);
      return drain(received);
    },
    /** Returns the samples that were waiting for input still to come. The resampler is then used up. */
    flush(): Float32Array {
      if (inputRate === OUTPUT_RATE) return new Float32Array(0);
      hold(new Float32Array(HALF));
      return drain(received);
    },
  };
}
