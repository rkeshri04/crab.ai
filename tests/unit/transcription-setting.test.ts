import { afterEach, describe, expect, it, vi } from "vitest";
import { prefersAccurate, storeAccuratePreference } from "@/lib/transcription/preference";
import { announcement, checkedState, describe as words, initialState, preferenceFor, type SettingState } from "@/lib/transcription/setting";

afterEach(() => vi.unstubAllGlobals());

const ok = { ok: true } as const;

describe("the stored preference", () => {
  it("keeps accurate, and the default as nothing", () => {
    const items = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, value),
      removeItem: (key: string) => items.delete(key),
    });
    expect(prefersAccurate()).toBe(false);
    storeAccuratePreference(true);
    expect([...items]).toEqual([["crab-transcription", "accurate"]]);
    expect(prefersAccurate()).toBe(true);
    storeAccuratePreference(false);
    expect(items.size).toBe(0);
  });

  it("counts blocked storage as the default, without throwing", () => {
    const blocked = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, removeItem: blocked });
    expect(prefersAccurate()).toBe(false);
    expect(() => storeAccuratePreference(true)).not.toThrow();
    expect(() => storeAccuratePreference(false)).not.toThrow();
  });
});

describe("the state when the page opens", () => {
  it("hides the row on phones and in the app", () => {
    expect(initialState({ ok: false, reason: "app" }, true, "complete")).toBe("hidden");
    expect(initialState({ ok: false, reason: "phone" }, false, "absent")).toBe("hidden");
  });

  it("says why a laptop can't run the model", () => {
    for (const reason of ["browser", "graphics", "storage"] as const) {
      expect(initialState({ ok: false, reason }, true, "absent")).toEqual({ status: "unsupported", reason });
    }
  });

  it("follows the choice and the stored files", () => {
    expect(initialState(ok, false, "complete")).toEqual({ status: "default" });
    expect(initialState(ok, true, "complete")).toEqual({ status: "ready" });
    expect(initialState(ok, false, "absent")).toEqual({ status: "absent" });
  });

  it("goes back to the default when the stored files are gone", () => {
    expect(initialState(ok, true, "partial")).toEqual({ status: "absent" });
    expect(initialState(ok, true, "absent")).toEqual({ status: "absent" });
  });
});

it("is too slow only over 6 seconds", () => {
  expect(checkedState(6_000)).toEqual({ status: "ready" });
  expect(checkedState(6_001)).toEqual({ status: "slow" });
});

it("has words, an announcement and a stored choice for every state", () => {
  const rows: [SettingState, string, string, boolean | null][] = [
    [{ status: "default" }, "Downloaded.", "", false],
    [{ status: "absent" }, "Runs on this laptop, in English and Spanish. A 570 MB download; 16 GB of memory recommended.", "", false],
    [{ status: "downloading", loaded: 0, total: 0 }, "Starting the download…", "Downloading the speech model.", null],
    [{ status: "downloading", loaded: 120e6, total: 570e6 }, "120 of 570 MB", "Downloading the speech model.", null],
    [{ status: "checking" }, "Checking how fast this laptop is…", "Checking how fast this laptop is…", null],
    [{ status: "ready" }, "Ready on this laptop.", "Ready on this laptop.", true],
    [{ status: "slow" }, "This laptop is too slow to keep up with speech, so recordings use the browser default.", "too slow", false],
    [{ status: "failed", problem: "storage-full" }, "enough room", "enough room", false],
    [{ status: "failed", problem: "network" }, "Check your connection", "Check your connection", false],
    [{ status: "failed", problem: "wrong-size" }, "weren't what was expected", "weren't what was expected", false],
    [{ status: "failed", problem: "start" }, "couldn't run", "couldn't run", false],
    [{ status: "unsupported", reason: "browser" }, "This browser can't", "", null],
    [{ status: "unsupported", reason: "graphics" }, "graphics can't", "", null],
    [{ status: "unsupported", reason: "storage" }, "about 1 GB", "", null],
  ];
  for (const [state, description, said, stored] of rows) {
    expect(words(state)).toContain(description);
    if (said) expect(announcement(state)).toContain(said);
    else expect(announcement(state)).toBe("");
    expect(preferenceFor(state)).toBe(stored);
  }
});
