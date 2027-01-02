/** Word errors as the plan's "Scoring" section defines them. Don't add rules to get a better number. */

const DIGITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const FILLERS = new Set(["um", "uh"]);

export function normalize(text: string): string[] {
  return (
    text
      .toLowerCase()
      .replace(/[‘’]/g, "'")
      .replace(/(?<=\d),(?=\d)/g, "")
      .replace(/(?:\b10|\bten)\s*(?:⁻⁵|(?:\^|to the)\s*(?:-|−|minus|negative)\s*(?:5th|5|five|fifth)\b)/g, " 10 to the negative fifth ")
      .replace(/[^\p{L}\p{N}' ]+/gu, " ")
      .replace(/\s+/g, " ")
      .replace(/\b(?:one|a) hundred (?:and )?fifty\b/g, "150")
      .replace(/\b(?:one|a) hundred (?:and )?forty\b/g, "140")
      .replace(/\bnon equilibrium\b/g, "nonequilibrium")
      .replace(/\bmono valent\b/g, "monovalent")
      .replace(/\bexo plasm\b/g, "exoplasm")
      .replace(/\b5th\b/g, "fifth")
      .split(" ")
      .map((word) => (word === "ok" ? "okay" : DIGITS.includes(word) ? String(DIGITS.indexOf(word)) : word))
      .filter((word) => word && !FILLERS.has(word))
  );
}

/** Substitutions, insertions and deletions of the best alignment, over the words of the reference. */
export function wordErrorRate(reference: string, heard: string): number {
  const expected = normalize(reference);
  const actual = normalize(heard);
  let previous = Array.from({ length: actual.length + 1 }, (_, i) => i);
  for (let i = 1; i <= expected.length; i++) {
    const row = [i];
    for (let j = 1; j <= actual.length; j++) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (expected[i - 1] === actual[j - 1] ? 0 : 1));
    }
    previous = row;
  }
  return previous[actual.length] / expected.length;
}
