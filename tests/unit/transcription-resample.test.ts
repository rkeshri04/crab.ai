import { describe, expect, it } from "vitest";
import { createResampler } from "@/lib/transcription/resample";

const tone = (rate: number, hz: number, seconds = 1) => Float32Array.from({ length: rate * seconds }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / rate));

function resample(samples: Float32Array, rate: number, chunk = samples.length) {
  const resampler = createResampler(rate);
  const out: number[] = [];
  for (let at = 0; at < samples.length; at += chunk) out.push(...resampler.push(samples.subarray(at, at + chunk)));
  return Float32Array.from([...out, ...resampler.flush()]);
}
/** Root mean square, leaving out the ends, where the filter sees silence next to the signal. */
const level = (samples: Float32Array) => {
  const middle = samples.subarray(200, -200);
  return Math.sqrt(middle.reduce((sum, value) => sum + value * value, 0) / middle.length);
};

describe("resampling to 16 kHz", () => {
  it.each([44_100, 48_000])("keeps a tone's level from %i Hz", (rate) => {
    for (const hz of [200, 1_000, 3_000, 5_000]) {
      const out = resample(tone(rate, hz), rate, 128);
      expect(out).toHaveLength(16_000);
      expect(Math.abs(level(out) / (0.5 / Math.SQRT2) - 1)).toBeLessThan(0.01);
    }
  });

  it.each([44_100, 48_000])("removes what 16 kHz can't hold, from %i Hz", (rate) => {
    expect(level(resample(tone(rate, 10_000), rate))).toBeLessThan(0.002);
  });

  it.each([8_000, 16_000, 44_100, 48_000])("gives the same samples however %i Hz input is split", (rate) => {
    const input = tone(rate, 700);
    const whole = resample(input, rate);
    for (const chunk of [1, 128, 4_097]) expect(resample(input, rate, chunk)).toEqual(whole);
  });

  it("handles a very short recording", () => {
    expect(resample(tone(48_000, 440).subarray(0, 30), 48_000)).toHaveLength(10);
    expect(resample(new Float32Array(0), 48_000)).toHaveLength(0);
  });
});
