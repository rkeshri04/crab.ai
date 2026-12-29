import type { AppleSignInPlugin, SignInPlugin } from "@nextshell/sign-in/web";
import type { PluginHandle } from "@nextshell/web";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signInOnAppleSheet, signInOnProviderPage } from "@/lib/provider-sign-in";

const SITE = "https://crab.test";
const PROVIDER_URL = "https://project.supabase.co/auth/v1/authorize?provider=google";

const signInWithOAuth = vi.fn();
const signInWithIdToken = vi.fn();
const auth = { signInWithOAuth, signInWithIdToken } as unknown as Parameters<typeof signInOnProviderPage>[0];
const replace = vi.fn();

/** A plugin of the app that ends what `open` starts with `answer`. */
function createPlugin(answer: object) {
  let finish: (done: object) => void = () => {};
  const call = vi.fn(async (_method: string, { id }: { id: string }) => void setTimeout(() => finish({ id, ...answer })));
  const on = (_event: string, handler: (done: object) => void) => {
    finish = handler;
    return () => {};
  };
  return { call, on };
}

beforeEach(() => {
  signInWithOAuth.mockReset().mockResolvedValue({ data: { url: PROVIDER_URL }, error: null });
  signInWithIdToken.mockReset().mockResolvedValue({ error: null });
  replace.mockReset();
  const location = { origin: SITE, href: `${SITE}/`, replace };
  vi.stubGlobal("location", location);
  vi.stubGlobal("window", { location });
});
afterEach(() => void vi.unstubAllGlobals());

describe("signInOnProviderPage", () => {
  const inApp = (answer: object) => {
    const plugin = createPlugin(answer);
    return { plugin: plugin as unknown as PluginHandle<SignInPlugin>, scheme: "crabai", call: plugin.call };
  };

  it("lets a browser go to the provider and come back to the site", async () => {
    await expect(signInOnProviderPage(auth, "google", null)).resolves.toBe(true);
    expect(signInWithOAuth).toHaveBeenCalledExactlyOnceWith({
      provider: "google",
      options: { redirectTo: `${SITE}/auth/callback`, skipBrowserRedirect: false },
    });
  });

  it("opens the provider in the app's sign-in browser and finishes in this page", async () => {
    const app = inApp({ url: "crabai://sign-in?code=abc" });
    await expect(signInOnProviderPage(auth, "apple", app)).resolves.toBe(true);
    expect(signInWithOAuth).toHaveBeenCalledExactlyOnceWith({
      provider: "apple",
      options: { redirectTo: "crabai://sign-in", skipBrowserRedirect: true },
    });
    expect(app.call).toHaveBeenCalledExactlyOnceWith("open", { id: expect.any(String), url: PROVIDER_URL });
    expect(replace).toHaveBeenCalledExactlyOnceWith("/auth/callback?code=abc");
  });

  it("stays where it is when the user closes the app's browser", async () => {
    await expect(signInOnProviderPage(auth, "google", inApp({}))).resolves.toBe(false);
    expect(replace).not.toHaveBeenCalled();
  });

  it("says why it couldn't start", async () => {
    signInWithOAuth.mockResolvedValue({ data: { url: null }, error: new Error("Unsupported provider") });
    await expect(signInOnProviderPage(auth, "apple", null)).rejects.toThrow("Unsupported provider");
    await expect(signInOnProviderPage(auth, "apple", inApp({}))).rejects.toThrow("Unsupported provider");
  });
});

describe("signInOnAppleSheet", () => {
  const sheet = (answer: object) => createPlugin(answer) as unknown as PluginHandle<AppleSignInPlugin>;

  it("hands Supabase the token with the nonce the app was given, and returns the name", async () => {
    const plugin = createPlugin({ account: { user: "u", token: "t", givenName: "Ada", familyName: "Lovelace" } });
    await expect(signInOnAppleSheet(auth, plugin as unknown as PluginHandle<AppleSignInPlugin>)).resolves.toEqual({ name: "Ada Lovelace" });
    const { nonce } = plugin.call.mock.calls[0][1] as unknown as { nonce: string };
    expect(nonce).toEqual(expect.any(String));
    expect(signInWithIdToken).toHaveBeenCalledExactlyOnceWith({ provider: "apple", token: "t", nonce });
  });

  it("has no name after the first time", async () => {
    await expect(signInOnAppleSheet(auth, sheet({ account: { user: "u", token: "t" } }))).resolves.toEqual({ name: "" });
  });

  it("signs nobody in when the sheet is closed, and says so when Supabase refuses", async () => {
    await expect(signInOnAppleSheet(auth, sheet({}))).resolves.toBeNull();
    expect(signInWithIdToken).not.toHaveBeenCalled();
    signInWithIdToken.mockResolvedValue({ error: new Error("Bad ID token") });
    await expect(signInOnAppleSheet(auth, sheet({ account: { user: "u", token: "t" } }))).rejects.toThrow("Bad ID token");
  });
});
