import { signInWithApple, signInWithBrowser, type AppleSignInPlugin, type SignInPlugin } from "@nextshell/sign-in/web";
import type { PluginHandle } from "@nextshell/web";
import type { SupabaseClient } from "@supabase/supabase-js";

/*
 * Signing in with Google or Apple, in a browser and in the iOS app. The Supabase
 * client is passed in, so these can be tested without one.
 */

export type Provider = "google" | "apple";

type Auth = Pick<SupabaseClient["auth"], "signInWithOAuth" | "signInWithIdToken">;

const CALLBACK_PATH = "/auth/callback";

/** The iOS app's sign-in browser. Google refuses to work in the app's own webviews. */
export interface AppBrowser {
  plugin: PluginHandle<SignInPlugin>;
  /** What links into the app start with. */
  scheme: string;
}

/**
 * Signs in on the provider's page, which leads to /auth/callback. Resolves with
 * whether this page is being left, which it isn't if the user closed the app's
 * sign-in browser. `app` is null in a browser.
 */
export async function signInOnProviderPage(auth: Auth, provider: Provider, app: AppBrowser | null): Promise<boolean> {
  const { data, error } = await auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: app ? `${app.scheme}://sign-in` : window.location.origin + CALLBACK_PATH,
      skipBrowserRedirect: app !== null,
    },
  });
  if (error) throw new Error(error.message);
  // Finishing in this page keeps the session's cookies in the app.
  return app ? signInWithBrowser(app.plugin, { url: data.url, callbackPath: CALLBACK_PATH }) : true;
}

/**
 * Signs in with the iOS app's own Apple sheet. Resolves with the user's name, which
 * Apple tells only the first time and Supabase doesn't keep, or null if they closed the sheet.
 */
export async function signInOnAppleSheet(auth: Auth, apple: PluginHandle<AppleSignInPlugin>): Promise<{ name: string } | null> {
  const account = await signInWithApple(apple);
  if (!account) return null;
  const { token, nonce, givenName, familyName } = account;
  const { error } = await auth.signInWithIdToken({ provider: "apple", token, nonce });
  if (error) throw new Error(error.message);
  return { name: [givenName, familyName].filter(Boolean).join(" ") };
}
