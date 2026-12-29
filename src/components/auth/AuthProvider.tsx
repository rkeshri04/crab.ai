"use client";

import { useCallback, useEffect, useMemo, useRef, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { AppleSignInPlugin, SignInPlugin } from "@nextshell/sign-in/web";
import { useApp, usePlugin } from "@nextshell/web";
import { z } from "zod";
import { AuthContext, type AuthContextType, type AuthUser } from "@/hooks/useAuth";
import { publicEnv } from "@/lib/env";
import { passwordReset, replacePassword } from "@/lib/passwords";
import { signInOnAppleSheet, signInOnProviderPage } from "@/lib/provider-sign-in";
import { createClient, createDetachedClient } from "@/lib/supabase/client";
import { changePasswordSchema, credentialsSchema, emailSchema, newPasswordSchema } from "@/lib/validation";
import { setMissingDisplayName } from "@/server/actions/profile";
import { useTurnstile } from "./turnstile";

/** The input as the schema takes it, or an Error saying what is wrong with it. */
function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid input.");
  return parsed.data;
}

// In case the browser stays after all, e.g. the user pressed Stop.
const LEAVING_MS = 10_000;

/** Resolves when the browser comes back to this page after leaving it. */
const pageLeft = () =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, LEAVING_MS);
    const back = () => {
      clearTimeout(timer);
      resolve();
    };
    window.addEventListener("pageshow", back, { once: true });
  });

/** The user is signed in by now and can enter a name in settings, so a failure is only logged. */
async function saveName(name: string) {
  try {
    const { error } = await setMissingDisplayName({ name });
    if (error) console.warn("Couldn't save the name from Apple.", error);
  } catch (error) {
    console.warn("Couldn't save the name from Apple.", error);
  }
}

/**
 * Auth state and actions for the whole app. `user` always comes from the
 * server (verified JWT claims, src/server/auth.ts), so the first render is
 * already signed in or out. After any change (sign-in, sign-out, a sign-out in
 * another tab) the server is asked to re-render, and the new user flows back
 * in here.
 */
export function AuthProvider({ initialUser, children }: { initialUser: AuthUser | null; children: ReactNode }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { containerRef: captchaRef, getToken: getCaptchaToken } = useTurnstile(publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  const scheme = useApp()?.scheme;
  const signInBrowser = usePlugin<SignInPlugin>("sign-in");
  const appleSheet = usePlugin<AppleSignInPlugin>("apple-sign-in");
  const userId = initialUser?.id ?? null;
  const [moving, startMoving] = useTransition();
  const arrivals = useRef<(() => void)[]>([]);
  useEffect(() => {
    if (moving) return;
    for (const arrived of arrivals.current.splice(0)) arrived();
  }, [moving]);

  /** Runs a router call, and resolves once the page it leads to is on screen. */
  const arrive = useCallback(
    (move: () => void) =>
      new Promise<void>((resolve) => {
        arrivals.current.push(resolve);
        startMoving(move);
      }),
    [],
  );

  /** Set during a sign-in that has more to do before the dashboard, which reads the name only once, may show. */
  const finishing = useRef(false);
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (finishing.current) return;
      // Used only to notice a change; who the user is comes from the server.
      if ((event === "SIGNED_OUT" && userId) || (event === "SIGNED_IN" && session?.user.id !== userId)) {
        router.refresh();
      }
    });
    return () => subscription.unsubscribe();
  }, [supabase, router, userId]);

  const value = useMemo<AuthContextType>(
    () => ({
      user: initialUser,

      async signInWithProvider(provider) {
        if (provider === "apple" && appleSheet) {
          finishing.current = true;
          try {
            const account = await signInOnAppleSheet(supabase.auth, appleSheet);
            if (!account) return;
            if (account.name) await saveName(account.name);
          } finally {
            finishing.current = false;
          }
          return arrive(() => router.refresh());
        }
        const app = signInBrowser && scheme ? { plugin: signInBrowser, scheme } : null;
        if (await signInOnProviderPage(supabase.auth, provider, app)) await pageLeft();
      },

      async signInWithEmail(email, password) {
        const input = parse(credentialsSchema, { email: email.trim(), password });
        const captchaToken = await getCaptchaToken();
        const { error } = await supabase.auth.signInWithPassword({ ...input, options: { captchaToken } });
        if (error) throw new Error(error.message);
        await arrive(() => router.refresh());
      },

      async signUpWithEmail(email, password) {
        const input = parse(credentialsSchema, { email: email.trim(), password });
        const captchaToken = await getCaptchaToken();
        const { error } = await supabase.auth.signUp({
          ...input,
          options: { captchaToken, emailRedirectTo: `${window.location.origin}/auth/confirm` },
        });
        if (error) throw new Error(error.message);
      },

      async requestPasswordReset(email) {
        const address = parse(emailSchema, email.trim());
        const captchaToken = await getCaptchaToken();
        // The email's link is /auth/confirm, which passes the token on to /reset-password.
        const { error } = await createDetachedClient().auth.resetPasswordForEmail(address, {
          captchaToken,
          redirectTo: `${window.location.origin}/auth/confirm`,
        });
        // As Supabase gave it: what may be shown depends on who is asking.
        if (error) throw error;
      },

      async changePassword(input) {
        const { current, password } = parse(changePasswordSchema, input);
        const email = initialUser?.email;
        if (!email) throw new Error("Sign in again to change your password.");
        const captchaToken = await getCaptchaToken();
        return replacePassword(supabase.auth, { email, current, password, captchaToken });
      },

      startPasswordReset(tokenHash) {
        const reset = passwordReset(createDetachedClient().auth, tokenHash);
        return async (input) => {
          const changed = await reset(parse(newPasswordSchema, input).password);
          // This browser's own session for that account has just been ended; drop its cookies too.
          if (changed.userId === initialUser?.id) await supabase.auth.signOut({ scope: "local" });
          return changed;
        };
      },

      async signOut() {
        await supabase.auth.signOut();
        await arrive(() => {
          router.replace("/");
          router.refresh();
        });
      },
    }),
    [initialUser, supabase, router, getCaptchaToken, arrive, appleSheet, signInBrowser, scheme],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      {/* Turnstile challenge, shown only if Cloudflare needs an interaction. Fixed, so it never shifts the layout.
          Above dialogs and still clickable under one: changing a password can raise it from a dialog. */}
      <div ref={captchaRef} className="pointer-events-auto fixed bottom-4 left-1/2 z-[60] -translate-x-1/2" />
    </AuthContext.Provider>
  );
}
