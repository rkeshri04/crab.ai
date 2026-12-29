/** What the landing page's demo shows at a moment of its run: a lecture is recorded, saved and asked about. */

/** Seconds into the lecture of the moment the answer cites. */
export const CITED_AT = 146;
/** Where the lecture is as the run starts: near its end, so that it can be saved without skipping ahead. */
const JOINED_AT = 2834;

export const TRANSCRIPT = [
  { at: 0, text: "Today is about finding the highest point of a function. You’ll use this in almost every problem set from here on." },
  { at: 34, text: "Quick recap first. A function takes a number in and gives a number back, and its graph is every one of those pairs." },
  { at: 71, text: "Last week we drew the line that just touches the curve at one point. Its slope is what we called the derivative." },
  { at: 112, text: "So where the derivative is positive, the function is climbing. Where it’s negative, the function is falling." },
  { at: CITED_AT, text: "At the very top, climbing turns into falling, so the slope there has to be zero. That’s why we set the derivative to zero." },
  { at: 178, text: "Careful, though. The bottom of a valley is flat too, so always check both sides." },
  { at: 211, text: "Let’s try one. Take x squared minus four x. Its derivative is two x minus four, so the curve is flat where x is two." },
  { at: 2668, text: "If the derivative goes from positive to negative, you’re at the top of a hill. That’s the whole test." },
  { at: 2697, text: "If it goes from negative to positive, you’re at the bottom of a valley instead." },
  { at: 2726, text: "Most word problems are this same idea. Write down what you want the most of, then find where its curve is flat." },
  { at: 2756, text: "Last example. You have a hundred metres of fence, and you want the biggest rectangle it can go around." },
  { at: 2781, text: "Write the area using only the width, and you get fifty w minus w squared." },
  { at: 2807, text: "Its derivative is fifty minus two w. Set that to zero, and the width is twenty-five metres." },
  { at: JOINED_AT, text: "So the best rectangle is a square. That’s it for today. Try the first five problems before Thursday." },
];

export const QUESTION = "Why do we set the derivative to zero?";
export const ANSWER = "The top of a curve is flat: it has stopped climbing and hasn’t started falling. So the slope there is zero";

// Milliseconds into the run.
const SPEAKING = [400, 4600] as const;
const STOPPED = 5700;
const SAVED = 6600;
const INPUT_CLICKED = 8000;
const TYPING = [8200, 9700] as const;
const SENT = 10_100;
const ANSWERING = [11_000, 12_500] as const;
const CITATION_CLICKED = 13_900;
export const DEMO_MS = 15_300;

export const LECTURE_SECONDS = JOINED_AT + Math.floor(STOPPED / 1000);

export type CursorTarget = "stop" | "input" | "citation";

/** When the pointer heads for each target, when it presses it, and when it is gone. */
const CURSOR: { target: CursorTarget; from: number; click: number; until: number }[] = [
  { target: "stop", from: 4800, click: STOPPED - 150, until: SAVED },
  { target: "input", from: 7200, click: INPUT_CLICKED - 150, until: TYPING[0] },
  { target: "citation", from: 13_000, click: CITATION_CLICKED - 150, until: 14_800 },
];

const progress = (ms: number, [from, to]: readonly [number, number]) => Math.min(1, Math.max(0, (ms - from) / (to - from)));

function firstWords(text: string, share: number) {
  const words = text.split(" ");
  return words.slice(0, Math.floor(words.length * share)).join(" ");
}

export function demoFrame(ms: number) {
  const live = TRANSCRIPT.length - 1;
  const cursor = CURSOR.find(({ from, until }) => ms >= from && ms < until);

  return {
    stopped: ms >= STOPPED,
    saved: ms >= SAVED,
    /** The recording's clock, in real time. */
    clock: JOINED_AT + Math.floor(Math.min(ms, STOPPED) / 1000),
    /** The live transcript's paragraphs so far, of which only the last ones fit. */
    heard: [...TRANSCRIPT.slice(live - 6, live).map(({ text }) => text), firstWords(TRANSCRIPT[live].text, progress(ms, SPEAKING))].filter(Boolean),
    inputFocused: ms >= INPUT_CLICKED && ms < SENT,
    typed: ms < SENT ? QUESTION.slice(0, Math.floor(QUESTION.length * progress(ms, TYPING))) : "",
    asked: ms >= SENT,
    thinking: ms >= SENT && ms < ANSWERING[0],
    answer: firstWords(ANSWER, progress(ms, ANSWERING)),
    /** The answer is complete, and ends in the time it cites. */
    citing: ms >= ANSWERING[1],
    atCitation: ms >= CITATION_CLICKED,
    cursor: cursor?.target ?? null,
    pressing: cursor !== undefined && ms >= cursor.click && ms < cursor.click + 200,
  };
}
