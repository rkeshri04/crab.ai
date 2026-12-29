"use client";

import { Link, useNative } from "@nextshell/web";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import logo from "@/assets/icons/crab-logo/logo.svg";
import { LectureDemo } from "@/components/landing/LectureDemo";
import { ProviderButtons } from "@/components/landing/ProviderButtons";
import { Brand } from "@/components/layout/Brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { publicResetError, RESET_REQUESTED } from "@/lib/passwords";
import type { Provider } from "@/lib/provider-sign-in";
import { useRef, useState } from "react";

const SUBMIT_LABELS = { signIn: "Sign in", signUp: "Create account", reset: "Send reset link" };

/** What the form says at the top. */
const INTRO = {
  signIn: { title: "Welcome to Crab.ai", body: "Sign in to pick up where you left off." },
  signUp: { title: "Create your account", body: "Record a lecture, then ask it anything." },
  reset: { title: "Reset your password", body: "We'll email you a link to set a new one." },
} satisfies Record<keyof typeof SUBMIT_LABELS, { title: string; body: string }>;

const BUSY_LABELS = { signIn: "Signing in…", signUp: "Creating account…", reset: "Sending…" } satisfies Record<keyof typeof SUBMIT_LABELS, string>;

function OrDivider() {
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className="flex-1 h-px bg-border" />
      <span>or</span>
      <span className="flex-1 h-px bg-border" />
    </div>
  );
}

/** The landing page. On a phone it is only the sign-in form, filling one screen. */
export function LandingPage({ showApple }: { showApple: boolean }) {
  const native = useNative();
  const { signInWithProvider, signInWithEmail, signUpWithEmail, requestPasswordReset } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<keyof typeof SUBMIT_LABELS>("signIn");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // /auth/confirm leads here with ?confirmed.
  const confirmed = useSearchParams().has("confirmed");
  const [message, setMessage] = useState<string | null>(confirmed ? "Email confirmed. Sign in to continue." : null);
  const emailRef = useRef<HTMLInputElement>(null);

  /** Moves to or from asking for a reset link. The button pressed goes away, so the focus moves to the form. */
  const switchTo = (next: typeof mode) => {
    setMode(next);
    setError(null);
    setMessage(null);
    emailRef.current?.focus();
  };

  const sendResetLink = async () => {
    try {
      await requestPasswordReset(email);
    } catch (err) {
      const shown = publicResetError(err);
      if (shown !== null) throw new Error(shown);
    }
    setMessage(RESET_REQUESTED);
  };

  const handleProvider = async (provider: Provider) => {
    setError(null);
    setMessage(null);
    try {
      await signInWithProvider(provider);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setMessage(null);

    try {
      if (mode === "reset") {
        await sendResetLink();
      } else if (mode === "signUp") {
        await signUpWithEmail(email, password);
        // Supabase sends a registered address nothing, and this message mustn't say which case it was.
        setMessage("If that email is new, check your inbox to confirm it. Otherwise, sign in.");
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col max-md:min-h-dvh lg:flex-row">
      <section className="flex flex-col px-10 pt-10 lg:flex-1 lg:px-12 lg:pb-10 max-md:hidden native:hidden">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col lg:max-w-3xl">
          <Brand />
          <div className="mt-12 lg:my-auto lg:py-6">
            <h1 className="text-balance text-4xl font-bold leading-[1.05] tracking-[-0.02em] text-foreground lg:max-w-xl lg:text-5xl xl:text-6xl">
              Ask your lecture what you missed.
            </h1>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-muted-foreground">
              Crab.ai transcribes while you listen. Ask a question, and the answer shows you where in the lecture it was said.
            </p>
            <LectureDemo className="mt-8 max-lg:hidden" />
          </div>
        </div>
      </section>

      <section className="flex flex-1 flex-col items-center px-10 lg:w-[26rem] lg:flex-none lg:border-l lg:border-border lg:bg-card xl:w-[30rem] max-md:px-6 max-md:pt-12 max-md:pb-4 native:pt-6">
        <div className="my-auto w-full max-w-md space-y-6 py-12 lg:max-w-sm max-md:my-0 max-md:flex max-md:flex-1 max-md:flex-col max-md:py-0">
          <div>
            <Image src={logo} alt="" priority className="size-16 md:hidden" />
            <h1 className="mt-5 text-3xl font-bold tracking-tight text-foreground md:hidden">{INTRO[mode].title}</h1>
            <h2 className="text-2xl font-bold tracking-tight text-foreground max-md:hidden">{INTRO[mode].title}</h2>
            <p className="mt-2 text-base text-muted-foreground">{INTRO[mode].body}</p>
          </div>

          {mode !== "reset" && (
            <div className="space-y-6 max-md:hidden">
              <ProviderButtons showApple={showApple} onSignIn={handleProvider} />
              <OrDivider />
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            <Input
              ref={emailRef}
              type="email"
              aria-label="Email"
              // The name iOS looks for to offer a saved password.
              autoComplete={native && mode !== "reset" ? "username" : "email"}
              className="h-11 max-md:h-[3.25rem] max-md:rounded-xl max-md:bg-card max-md:px-4"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            {mode !== "reset" && (
              <Input
                type="password"
                aria-label="Password"
                autoComplete={mode === "signUp" ? "new-password" : "current-password"}
                className="h-11 max-md:h-[3.25rem] max-md:rounded-xl max-md:bg-card max-md:px-4"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            )}
            {mode === "signIn" && (
              <div className="flex justify-end">
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-foreground max-md:min-h-11 max-md:text-sm"
                  onClick={() => switchTo("reset")}
                >
                  Forgot password?
                </button>
              </div>
            )}
            {/* Both stay in the page, or screen readers can miss what appears in them. */}
            <p role="alert" className={error ? "text-xs text-destructive max-md:text-sm" : "sr-only"}>{error}</p>
            <p role="status" className={message ? "text-xs text-success max-md:text-sm" : "sr-only"}>{message}</p>
            <Button type="submit" className="w-full h-11 text-sm font-medium max-md:h-[3.25rem] max-md:rounded-xl max-md:text-base max-md:font-semibold max-md:shadow-none" busy={submitting} busyLabel={BUSY_LABELS[mode]}>
              {SUBMIT_LABELS[mode]}
            </Button>
          </form>

          {mode === "reset" ? (
            <button
              type="button"
              className="w-full text-left text-xs text-muted-foreground hover:text-foreground max-md:text-center max-md:min-h-11 max-md:text-sm"
              onClick={() => switchTo("signIn")}
            >
              Back to sign in
            </button>
          ) : (
            <>
              {/* Rendered in both places, so that the focus order is what is seen at either width. */}
              <div className="space-y-6 md:hidden">
                <OrDivider />
                <ProviderButtons showApple={showApple} onSignIn={handleProvider} />
              </div>

              <button
                type="button"
                className="w-full text-left text-xs text-muted-foreground hover:text-foreground max-md:text-center mt-2 max-md:min-h-11 max-md:text-sm"
                onClick={() => setMode(mode === "signUp" ? "signIn" : "signUp")}
              >
                {mode === "signUp" ? "Already have an account? Sign in" : "New here? Create an account"}
              </button>
            </>
          )}

          <p className="text-xs text-muted-foreground md:text-balance max-md:text-center max-md:!mt-auto max-md:pt-6">
            By clicking continue, you agree to our{" "}
            <Link href="/terms" className="text-primary hover:underline">Terms of Service</Link> and{" "}
            <Link href="/privacy" className="text-primary hover:underline">Privacy Policy</Link>.
          </p>
        </div>
        <footer className="w-full max-w-md pb-10 lg:max-w-sm text-sm text-muted-foreground max-md:hidden native:hidden">© 2026 Crab.ai.</footer>
      </section>
    </div>
  );
}
