// The words the browser has heard while the speech model is still busy, each with when it was first heard,
// so that the model's text can replace them by time.

export interface DraftWords {
  /** Takes the recognizer's whole text so far: what is final, which only grows, and what may still change. */
  update: (final: string, interim: string, nowMs: number) => void;
  /** Removes the words first heard up to this time, and returns them. */
  take: (untilMs: number) => string;
  /** The words not taken yet. */
  rest: () => string;
}

const split = (text: string) => text.split(/\s+/).filter(Boolean);

export function createDraftWords(): DraftWords {
  let words: string[] = [];
  let heard: number[] = [];
  let taken = 0;
  let finalCount = 0;

  return {
    update(final, interim, nowMs) {
      const finalWords = split(final);
      words = [...finalWords, ...split(interim)];
      // A word keeps its time by its place. When words become final, possibly fewer than were heard, what
      // follows them counts as new: showing a word twice is better than losing it.
      const kept = finalWords.length > finalCount ? finalWords.length : words.length;
      finalCount = finalWords.length;
      heard = words.map((_, i) => (i < kept ? (heard[i] ?? nowMs) : nowMs));
      taken = Math.min(taken, kept);
    },
    take(untilMs) {
      const from = taken;
      while (taken < words.length && heard[taken] <= untilMs) taken++;
      return words.slice(from, taken).join(" ");
    },
    rest: () => words.slice(taken).join(" "),
  };
}
