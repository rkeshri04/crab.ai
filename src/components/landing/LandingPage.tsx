"use client";

import { Link, useNative } from "@nextshell/web";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import logo from "@/assets/icons/crab-logo/logo.svg";
import { LectureDemo } from "@/components/landing/LectureDemo";
import { Brand } from "@/components/layout/Brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { publicResetError, RESET_REQUESTED } from "@/lib/passwords";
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

function GoogleButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="outline"
      className="w-full h-11 text-sm font-medium max-md:h-[3.25rem] max-md:rounded-xl max-md:bg-card max-md:text-base"
      onClick={onClick}
    >
      <svg aria-hidden className="w-5 h-5 mr-3" viewBox="0 0 24 24">
        <path
          fill="#4285F4"
          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        />
        <path
          fill="#34A853"
          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        />
        <path
          fill="#FBBC05"
          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        />
        <path
          fill="#EA4335"
          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        />
      </svg>
      Continue with Google
    </Button>
  );
}

/** The landing page. On a phone it is only the sign-in form, filling one screen. The iOS app shows no Google sign-in. */
export function LandingPage() {
  const native = useNative();
  const { signInWithGoogle, signInWithEmail, signUpWithEmail, requestPasswordReset } = useAuth();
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

      <section className="flex flex-1 flex-col items-center px-10 lg:w-[26rem] lg:flex-none lg:border-l lg:border-border lg:bg-card xl:w-[30rem] max-md:px-6 max-md:pt-12 max-md:pb-4">
        <div className="my-auto w-full max-w-md space-y-6 py-12 lg:max-w-sm max-md:my-0 max-md:flex max-md:flex-1 max-md:flex-col max-md:py-0">
          <div>
            <Image src={logo} alt="" priority className="size-16 md:hidden" />
            <h1 className="mt-5 text-3xl font-bold tracking-tight text-foreground md:hidden">{INTRO[mode].title}</h1>
            <h2 className="text-2xl font-bold tracking-tight text-foreground max-md:hidden">{INTRO[mode].title}</h2>
            <p className="mt-2 text-base text-muted-foreground">{INTRO[mode].body}</p>
          </div>

          {/* Google signs in through the system browser, and the iOS app can't get that session back. */}
          {mode !== "reset" && (
            <div className="space-y-6 max-md:hidden native:hidden">
              <GoogleButton onClick={signInWithGoogle} />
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
              <div className="space-y-6 md:hidden native:hidden">
                <OrDivider />
                <GoogleButton onClick={signInWithGoogle} />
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
