import { describe, expect, it } from "vitest";
import { normalize, wordErrorRate } from "../transcription-eval/score";

describe("Spanish scoring", () => {
  it("writes its number words as digits and drops its fillers, keeping accents", () => {
    expect(normalize("Eh, ¿Después de DOS días?", "es")).toEqual(["después", "de", "2", "días"]);
    expect(normalize("despue\u0301s", "es")).toEqual(["después"]);
  });

  it("leaves English rules out of Spanish and Spanish ones out of English", () => {
    expect(normalize("one ok", "es")).toEqual(["one", "ok"]);
    expect(normalize("dos eh")).toEqual(["dos", "eh"]);
    expect(wordErrorRate("tres nubes", "3 nubes", "es")).toBe(0);
  });
});
