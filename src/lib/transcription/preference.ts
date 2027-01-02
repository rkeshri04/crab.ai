// Which transcription this laptop's user chose. Kept in the browser, not the account, as the model is stored here only.

const KEY = "crab-transcription";
const OFFERED = new Set(["en", "es"]);

/** Says whether the speech model is offered for a language. */
export const offersAccurate = (language: string) => OFFERED.has(language);

/** Says whether accurate transcription was chosen. Blocked storage counts as not. */
export function prefersAccurate(): boolean {
  try {
    return localStorage.getItem(KEY) === "accurate";
  } catch {
    return false;
  }
}

/** Keeps the choice; the default is kept as nothing. Blocked storage keeps nothing. */
export function storeAccuratePreference(accurate: boolean): void {
  try {
    if (accurate) localStorage.setItem(KEY, "accurate");
    else localStorage.removeItem(KEY);
  } catch {
    // The choice then lasts only as long as the page.
  }
}
