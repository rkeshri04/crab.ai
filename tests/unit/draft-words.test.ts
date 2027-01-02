import { describe, expect, it } from "vitest";
import { createDraftWords } from "@/lib/recording/draftWords";

describe("draft words", () => {
  it("takes them by when they were first heard, also after they are revised", () => {
    const words = createDraftWords();
    words.update("", "a bee", 1_000);
    words.update("", "a bee sea", 2_000);
    words.update("", "A B C", 3_000);
    expect(words.take(1_000)).toBe("A B");
    expect(words.take(1_000)).toBe("");
    expect(words.rest()).toBe("C");
  });

  it("shows a word again rather than lose the one after fewer final words", () => {
    const words = createDraftWords();
    words.update("", "gonna go now", 1_000);
    words.take(1_000);
    words.update("going now", "next", 5_000);
    expect(words.rest()).toBe("next");
  });
});
