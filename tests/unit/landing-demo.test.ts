import { describe, expect, it } from "vitest";
import { ANSWER, CITED_AT, DEMO_MS, demoFrame, LECTURE_SECONDS, QUESTION, TRANSCRIPT } from "@/lib/landing-demo";

const frames = Array.from({ length: Math.ceil(DEMO_MS / 33) + 1 }, (_, i) => demoFrame(Math.min(DEMO_MS, i * 33)));

describe("demoFrame", () => {
  it("starts while recording, with nothing asked", () => {
    expect(demoFrame(0)).toMatchObject({ stopped: false, saved: false, asked: false, typed: "", answer: "", cursor: null });
  });

  it("ends on the whole answer, at the moment it cites", () => {
    expect(demoFrame(DEMO_MS)).toMatchObject({
      saved: true, asked: true, thinking: false, typed: "", answer: ANSWER, citing: true, atCitation: true, cursor: null, pressing: false,
    });
  });

  it("runs the recording's clock in real time, up to the length of the saved lecture", () => {
    for (let i = 1; i < frames.length; i++) {
      expect(frames[i].clock - frames[i - 1].clock).toBeGreaterThanOrEqual(0);
      expect(frames[i].clock - frames[i - 1].clock).toBeLessThanOrEqual(1);
    }
    expect(frames.at(-1)!.clock).toBe(LECTURE_SECONDS);
  });

  it("has heard the last words before it is stopped", () => {
    expect(frames.find((frame) => frame.stopped)!.heard.at(-1)).toBe(TRANSCRIPT.at(-1)!.text);
  });

  it("goes through its steps in order", () => {
    const first = (matches: (frame: (typeof frames)[number]) => boolean) => frames.findIndex(matches);
    const steps = [
      first((frame) => frame.cursor === "stop"),
      first((frame) => frame.stopped),
      first((frame) => frame.saved),
      first((frame) => frame.cursor === "input"),
      first((frame) => frame.inputFocused),
      first((frame) => frame.typed === QUESTION),
      first((frame) => frame.asked),
      first((frame) => frame.answer !== ""),
      first((frame) => frame.citing),
      first((frame) => frame.cursor === "citation"),
      first((frame) => frame.atCitation),
    ];
    expect(steps).not.toContain(-1);
    expect(steps).toEqual([...new Set(steps)].sort((a, b) => a - b));
  });

  it("cites a moment of a transcript in order of time, within the lecture", () => {
    const times = TRANSCRIPT.map(({ at }) => at);
    expect(times).toContain(CITED_AT);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times.at(-1)).toBeLessThan(LECTURE_SECONDS);
  });
});
