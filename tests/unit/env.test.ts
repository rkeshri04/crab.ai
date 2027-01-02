import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const speechModelUrl = async (value: string | undefined) => {
  vi.stubEnv("NEXT_PUBLIC_SPEECH_MODEL_URL", value);
  vi.resetModules();
  return (await import("@/lib/env")).publicEnv.NEXT_PUBLIC_SPEECH_MODEL_URL;
};

describe("NEXT_PUBLIC_SPEECH_MODEL_URL", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.example");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("counts as unset when missing or empty", async () => {
    expect(await speechModelUrl(undefined)).toBeUndefined();
    expect(await speechModelUrl("")).toBeUndefined();
  });

  it("drops a trailing slash", async () => {
    expect(await speechModelUrl("http://127.0.0.1:4520/")).toBe("http://127.0.0.1:4520");
    expect(await speechModelUrl("https://models.example/speech")).toBe("https://models.example/speech");
  });

  it("rejects what isn't a web address", async () => {
    await expect(speechModelUrl("models")).rejects.toThrow();
    await expect(speechModelUrl("localhost:4520")).rejects.toThrow();
  });
});
