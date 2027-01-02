import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type BrowserContext, type Page } from "@playwright/test";
import { afterAll, expect, it } from "vitest";
import { wordErrorRate } from "./score";

/** `pnpm eval:transcription`: see README.md in this folder. Runs the real model, so it isn't part of `pnpm test`. */

const ROOT = path.resolve(import.meta.dirname, "../..");
const CASES = path.join(import.meta.dirname, "cases");
const APP_PORT = 5181;
const APP = `http://localhost:${APP_PORT}`;
const MODEL = "http://127.0.0.1:4520";
const DEV = process.env.TRANSCRIPTION_EVAL_SERVER === "dev";

/** The most word errors each clip may have; a clip without a limit is only reported. */
const LIMITS: Record<string, number | undefined> = {
  biology: 0.04,
  algorithms: 0.045,
  "biology-noisy": 0.08,
  "algorithms-noisy": 0.2,
  spanish: 0.08,
  "spanish-noisy": undefined,
};
const MIN_SPEED = 3;
const MAX_MEMORY_MB = 2800;
const MAX_LEFT_MB = 400;

const env = {
  ...process.env,
  NEXT_DIST_DIR: ".next-e2e",
  NEXT_PUBLIC_SPEECH_MODEL_URL: MODEL,
  // Nothing here signs in; placeholders keep any real project out of the run.
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:1",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_eval",
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
  TRANSCRIPTION_EVAL: "TRUE",
};

const servers: ChildProcess[] = [];
const profile = mkdtempSync(path.join(tmpdir(), "transcription-eval-"));
let context: BrowserContext | undefined;

afterAll(async () => {
  await context?.close();
  servers.forEach((server) => server.kill());
  rmSync(profile, { recursive: true, force: true });
});

async function start(command: string, args: string[], url: string) {
  const server = spawn(command, args, { cwd: ROOT, env, stdio: ["ignore", "ignore", "inherit"] });
  servers.push(server);
  for (let waited = 0; waited < 120_000; waited += 250) {
    if (server.exitCode !== null) throw new Error(`${args.join(" ")} ended: is its port taken?`);
    if (await fetch(url).then(() => true, () => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Nothing answered at ${url}.`);
}

/** The memory of the browser's processes added up, in MB: as Activity Monitor counts it, and resident. */
function memory() {
  const processes = execFileSync("ps", ["-axo", "pid=,ppid=,rss=,command="], { encoding: "utf8", maxBuffer: 1 << 24 })
    .split("\n")
    .map((line) => line.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/))
    .filter((match) => match !== null)
    .map(([, pid, ppid, rss, command]) => ({ pid, ppid, rss: Number(rss), command }));
  const ours = new Set(processes.filter((p) => p.command.includes(profile)).map((p) => p.pid));
  for (let size = 0; size !== ours.size; ) {
    size = ours.size;
    processes.filter((p) => ours.has(p.ppid)).forEach((p) => ours.add(p.pid));
  }
  const rss = processes.filter((p) => ours.has(p.pid)).reduce((sum, p) => sum + p.rss / 1024, 0);
  // One process at a time: for several at once it also prints a total, which would be counted twice.
  let footprint = 0;
  for (const pid of ours) {
    const report = execFileSync("footprint", ["-f", "bytes", "-p", pid], { encoding: "utf8", maxBuffer: 1 << 24 });
    footprint += Number(report.match(/Footprint:\s+(\d+) B/)?.[1] ?? 0) / 2 ** 20;
  }
  if (!footprint) throw new Error("Couldn't read the memory from footprint.");
  return { footprint: Math.round(footprint), rss: Math.round(rss) };
}

const requests = new Set<string>();
const problems: string[] = [];

async function open() {
  context = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true, args: ["--enable-unsafe-webgpu"] });
  context.on("request", (request) => requests.add(request.url()));
  const page = context.pages()[0] ?? (await context.newPage());
  page.on("console", (message) => {
    if (message.type() === "error" || /content security policy/i.test(message.text())) problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  return page;
}

async function result(page: Page, action: () => Promise<unknown>) {
  await action();
  const output = page.getByTestId("result");
  await output.filter({ hasText: /^\{/ }).waitFor({ timeout: 10 * 60_000 });
  const answer = JSON.parse((await output.textContent())!);
  if (answer.error) throw new Error(`${answer.error}\n${problems.join("\n")}`);
  return answer;
}

const press = (page: Page, name: string) => result(page, () => page.getByRole("button", { name, exact: true }).click());

it("transcribes the clips within the limits", { timeout: 30 * 60_000 }, async () => {
  const names = DEV ? ["biology"] : Object.keys(LIMITS);
  for (const name of names) {
    if (!existsSync(path.join(CASES, `${name}.f32`))) throw new Error(`No ${name}.f32 in ${CASES}. See tests/transcription-eval/README.md.`);
  }

  // At a microphone's rate, so that the clips go through the resampler.
  for (const name of names) {
    const [clip, faster] = [path.join(CASES, `${name}.f32`), path.join(CASES, `${name}.48k.f32`)];
    if (!existsSync(faster)) execFileSync("ffmpeg", ["-v", "error", "-f", "f32le", "-ar", "16000", "-ac", "1", "-i", clip, "-ar", "48000", "-f", "f32le", faster]);
  }

  await start("node", ["scripts/speech-model/serve.mjs"], `${MODEL}/turbo-q4f16-v1/manifest.json`);
  execFileSync("node", ["scripts/speech-model/copy-runtime.mjs"], { cwd: ROOT });
  if (!DEV) execFileSync("pnpm", ["exec", "next", "build"], { cwd: ROOT, env, stdio: "inherit" });
  await start("pnpm", ["exec", "next", DEV ? "dev" : "start", "--port", String(APP_PORT)], APP);

  let page = await open();
  await page.goto(`${APP}/transcription-eval`, { timeout: 120_000 });
  const support = await press(page, "Check device");
  expect(support).toEqual({ ok: true });
  expect(await press(page, "Download model")).toEqual({ state: "complete" });
  // A new browser, so that what the download left in memory isn't counted.
  await context!.close();

  page = await open();
  const empty = memory();
  await page.goto(`${APP}/transcription-eval`, { timeout: 120_000 });

  const { loadMs } = await press(page, "Load");
  const workers = await Promise.all(page.workers().map((worker) => worker.evaluate(() => self.name)));
  const { speedCheckMs } = await press(page, "Speed check");

  const clips: { name: string; errors: number; speed: number; pieces: number; skipped: number }[] = [];
  for (const name of names) {
    const heard = await result(page, () => page.locator("input[type=file]").setInputFiles(path.join(CASES, `${name}.48k.f32`)));
    const reference = readFileSync(path.join(CASES, `${name.replace("-noisy", "")}.txt`), "utf8");
    writeFileSync(path.join(CASES, `${name}.heard.txt`), `${heard.text}\n`);
    clips.push({ name, errors: wordErrorRate(reference, heard.text, name.startsWith("spanish") ? "es" : "en"), speed: heard.audioSeconds / heard.seconds, pieces: heard.pieces, skipped: heard.skipped });
  }

  const after = memory();
  await press(page, "Dispose");
  await page.waitForTimeout(5_000);
  const disposed = memory();

  const outside = [...requests].filter((url) => /^https?:/.test(url) && ![APP, MODEL].includes(new URL(url).origin));
  const limit = (name: string) => (LIMITS[name] === undefined ? "no limit" : `limit ${100 * LIMITS[name]}%`);
  const report = [
    `Server: ${DEV ? "next dev" : "production build"}, ${context!.browser()?.version() ?? "Chromium"}`,
    `Worker names: ${workers.join(", ")}`,
    `Load: ${(loadMs / 1000).toFixed(1)} s. Speed check: ${Math.round(speedCheckMs)} ms`,
    ...clips.map((c) => `${c.name}: ${(100 * c.errors).toFixed(1)}% word errors (${limit(c.name)}), ${c.speed.toFixed(1)}x real time, ${c.pieces} pieces, ${c.skipped} skipped`),
    `Memory in MB, footprint / resident: empty ${empty.footprint} / ${empty.rss}, after transcribing ${after.footprint} / ${after.rss}, after dispose ${disposed.footprint} / ${disposed.rss}`,
    `Requests: ${requests.size}, of which runtime ${[...requests].filter((url) => url.includes("/ort/")).length}; elsewhere: ${outside.join(", ") || "none"}`,
    `Console problems: ${problems.join(" | ") || "none"}`,
  ].join("\n");
  writeFileSync(path.join(CASES, DEV ? "report-dev.txt" : "report.txt"), `${report}\n`);
  console.log(report);

  expect(outside).toEqual([]);
  // Proves that the worker's requests were recorded too: only it asks for the runtime.
  expect([...requests].some((url) => url.includes("/ort/"))).toBe(true);
  expect(problems).toEqual([]);
  expect(workers).toContain("speech-model");
  for (const clip of clips) {
    const most = LIMITS[clip.name];
    if (most !== undefined) expect.soft(clip.errors, clip.name).toBeLessThanOrEqual(most);
    expect.soft(clip.speed, clip.name).toBeGreaterThanOrEqual(MIN_SPEED);
    // Every piece of these clips has words in it.
    expect.soft(clip.skipped, clip.name).toBe(0);
  }
  expect.soft(after.footprint).toBeLessThanOrEqual(MAX_MEMORY_MB);
  expect.soft(disposed.footprint - empty.footprint).toBeLessThanOrEqual(MAX_LEFT_MB);
});
