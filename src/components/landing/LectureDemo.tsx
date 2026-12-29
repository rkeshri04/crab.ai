"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, Flag, Mic, MousePointer2, RotateCcw, SkipForward, Square } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatDuration } from "@/lib/dashboard";
import { ANSWER, CITED_AT, DEMO_MS, demoFrame, LECTURE_SECONDS, QUESTION, TRANSCRIPT, type CursorTarget } from "@/lib/landing-demo";
import { cn, formatTime } from "@/lib/utils";

type Frame = ReturnType<typeof demoFrame>;

/** About 30 a second. */
const FRAME_MS = 33;
/** A tab left in the background carries on from where it was. */
const LONGEST_STEP_MS = 100;

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const target = (name: CursorTarget) => ({ "data-demo-target": name });

/**
 * A lecture recorded, saved and asked about, played once in a small copy of the app.
 * Nothing in it can be used, so it is hidden from screen readers, which get it as text.
 */
export function LectureDemo({ className }: { className?: string }) {
  const [elapsed, setElapsed] = useState(0);
  const clock = useRef(0);
  const playing = elapsed < DEMO_MS;
  const frame = demoFrame(elapsed);

  const goTo = (ms: number) => {
    clock.current = ms;
    setElapsed(ms);
  };

  useEffect(() => {
    if (!playing) return;
    // Below this width the demo isn't shown (see LandingPage).
    const wide = window.matchMedia("(min-width: 1024px)");
    let request = 0;
    let last: number | undefined;

    const tick = (now: number) => {
      const step = now - (last ?? now);
      if (last === undefined || step >= FRAME_MS) {
        last = now;
        // Checked as it starts only: Replay is then a choice to see it move.
        if (clock.current === 0 && reducedMotion()) clock.current = DEMO_MS;
        else clock.current = Math.min(DEMO_MS, clock.current + Math.max(1, Math.min(step, LONGEST_STEP_MS)));
        setElapsed(clock.current);
      }
      request = requestAnimationFrame(tick);
    };
    const update = () => {
      cancelAnimationFrame(request);
      last = undefined;
      if (wide.matches) request = requestAnimationFrame(tick);
    };

    update();
    wide.addEventListener("change", update);
    return () => {
      cancelAnimationFrame(request);
      wide.removeEventListener("change", update);
    };
  }, [playing]);

  return (
    <figure className={cn("relative", className)}>
      <figcaption className="sr-only">
        An example: a lecture is recorded and saved. Question: {QUESTION} Answer: {ANSWER}, said at {formatDuration(CITED_AT)} in the lecture.
      </figcaption>

      <div
        aria-hidden
        className="relative h-[clamp(19rem,calc(100dvh-27rem),28rem)] select-none overflow-hidden rounded-xl border border-border bg-background shadow-xl"
      >
        {frame.saved ? <SavedLecture frame={frame} /> : <LiveLecture frame={frame} elapsed={elapsed} />}
        <DemoCursor target={frame.cursor} pressing={frame.pressing} />
      </div>

      <Button
        variant="ghost"
        size="sm"
        className="absolute right-0 top-full mt-1 text-xs text-muted-foreground"
        // From just after the start, where reduced motion is no longer looked at.
        onClick={() => goTo(playing ? DEMO_MS : 1)}
      >
        {playing ? <SkipForward aria-hidden /> : <RotateCcw aria-hidden />}
        {playing ? "Skip demo" : "Replay demo"}
      </Button>
    </figure>
  );
}

function LiveLecture({ frame, elapsed }: { frame: Frame; elapsed: number }) {
  const round = "flex size-9 items-center justify-center rounded-full border border-border bg-card text-foreground [&_svg]:size-4";

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-border bg-card px-4 py-3">
        <Badge variant={frame.stopped ? "secondary" : "destructive"} className="shrink-0 gap-2">
          <span className="size-2 rounded-full bg-current" />
          {frame.stopped ? "STOPPED" : "RECORDING"}
        </Badge>
        <span className="truncate text-sm font-medium text-foreground">Finding maximums</span>
        <span className="ml-auto font-mono text-lg text-foreground">{formatTime(frame.clock)}</span>
        <span
          {...target("stop")}
          className={cn(buttonVariants({ variant: "recording", size: "sm" }), "w-32 shrink-0 transition", frame.pressing && "scale-95", frame.stopped && "opacity-50")}
        >
          <Square className="fill-current" />
          {frame.stopped ? "Saving..." : "Stop & Save"}
        </span>
      </div>

      {/* Its end stays in view, as the live transcript follows new text. */}
      <div className="flex min-h-0 flex-1 flex-col justify-end gap-4 overflow-hidden px-6 pb-4 text-base leading-relaxed text-foreground">
        {frame.heard.map((paragraph, i) => (
          <p key={i}>{paragraph}</p>
        ))}
      </div>

      <div className="flex items-center justify-center gap-3 pb-4">
        <span className={round}><Flag /></span>
        <span className="flex h-11 items-center gap-1 rounded-full border border-border bg-card px-6">
          {Array.from({ length: 15 }, (_, i) => (
            <span key={i} className="w-1 rounded-full bg-primary" style={{ height: `${frame.stopped ? 4 : waveHeight(i, elapsed)}px` }} />
          ))}
        </span>
        <span className={round}><Mic /></span>
      </div>
    </div>
  );
}

/** Uneven like a voice, but worked out from the time, so that server and browser draw the same. */
function waveHeight(bar: number, elapsed: number) {
  const step = Math.floor(elapsed / 90) + bar;
  return Math.round(4 + 20 * Math.abs(Math.sin(step * 1.7) * Math.cos(step * 0.6)));
}

function SavedLecture({ frame }: { frame: Frame }) {
  const scroller = useRef<HTMLDivElement>(null);
  const cited = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!frame.atCitation) return;
    const box = scroller.current!;
    const { offsetTop, offsetHeight } = cited.current!;
    box.scrollTo({ top: offsetTop - (box.clientHeight - offsetHeight) / 2, behavior: reducedMotion() ? "auto" : "smooth" });
  }, [frame.atCitation]);

  return (
    <div className="grid h-full motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500 grid-cols-[1fr_44%] xl:grid-cols-[1fr_20rem]">
      <div className="flex min-h-0 min-w-0 flex-col">
        <div className="flex h-12 shrink-0 items-center gap-3 border-b border-border px-5">
          <span className="truncate font-bold text-foreground">Finding maximums</span>
          <span className="ml-auto text-xs tabular-nums text-muted-foreground max-xl:hidden">{formatDuration(LECTURE_SECONDS)}</span>
        </div>
        <div ref={scroller} className="relative min-h-0 flex-1 space-y-2 overflow-hidden px-2 py-3 text-sm leading-relaxed text-foreground">
          {TRANSCRIPT.map(({ at, text }) => (
            <div
              key={at}
              ref={at === CITED_AT ? cited : undefined}
              className={cn("rounded-lg px-3 py-2 transition-colors duration-500", at === CITED_AT && frame.atCitation && "bg-primary/15")}
            >
              <span className="block text-xs tabular-nums text-muted-foreground">{formatDuration(at)}</span>
              <p>{text}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="flex min-h-0 min-w-0 flex-col border-l border-border bg-card motion-safe:animate-in motion-safe:slide-in-from-right motion-safe:duration-500">
        <div className="flex h-12 shrink-0 items-center border-b border-border px-4 font-semibold text-foreground">AI Assistant</div>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-4 text-sm">
          {frame.asked ? (
            <p className="max-w-[90%] self-end rounded-lg bg-primary px-3 py-2 text-primary-foreground">{QUESTION}</p>
          ) : (
            <p className="text-center text-muted-foreground">No conversation yet. Ask a question!</p>
          )}
          {frame.thinking && <p className="text-center text-muted-foreground">AI is thinking...</p>}
          {frame.answer && (
            <p className="self-start rounded-lg border border-border px-3 py-2 leading-relaxed text-foreground">
              {frame.answer}{" "}
              {frame.citing && (
                <span
                  {...target("citation")}
                  className={cn("rounded px-1.5 font-medium tabular-nums text-primary transition-colors", frame.pressing ? "bg-primary/30" : "bg-primary/10")}
                >
                  {formatDuration(CITED_AT)}
                </span>
              )}
            </p>
          )}
        </div>
        <div className="p-3 pt-0">
          <div
            {...target("input")}
            className={cn("flex h-11 items-center gap-2 rounded-xl border border-input bg-background p-1.5 text-sm", frame.inputFocused && "ring-2 ring-ring")}
          >
            {/* Its end stays in view once it is longer than the box. */}
            <span className="flex min-w-0 flex-1 justify-end overflow-hidden whitespace-pre pl-2">
              <span className="min-w-full shrink-0 text-foreground">
                {frame.typed}
                {frame.inputFocused ? (
                  <span className="inline-block h-4 w-px translate-y-0.5 bg-foreground" />
                ) : (
                  <span className="text-muted-foreground">Ask about this...</span>
                )}
              </span>
            </span>
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-all [&_svg]:size-4",
                !frame.typed && "scale-75 opacity-0",
              )}
            >
              <ArrowUp />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The pointer that moves to what is pressed next. */
function DemoCursor({ target: name, pressing }: { target: CursorTarget | null; pressing: boolean }) {
  const cursor = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = cursor.current!;
    const box = element.parentElement!;
    const to = name && box.querySelector(`[data-demo-target="${name}"]`);
    if (!to) return;
    const from = box.getBoundingClientRect();
    const { left, top, width, height } = to.getBoundingClientRect();
    element.style.left = `${left - from.left + width / 2}px`;
    element.style.top = `${top - from.top + height / 2}px`;
  }, [name]);

  return (
    <div
      ref={cursor}
      className={cn("absolute left-2/3 top-3/4 z-10 transition-[left,top,opacity] duration-500 ease-in-out", !name && "opacity-0")}
    >
      <MousePointer2 className={cn("size-5 fill-foreground text-background drop-shadow transition-transform", pressing && "scale-75")} />
    </div>
  );
}
