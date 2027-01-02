// Creates the clips of the transcription evaluation in cases/ (see README.md). Needs ffmpeg and numpy.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const CLIPS = [
  {
    name: "biology",
    video: "https://archive.org/download/MIT7.016F18/MIT7_016F18_lec11_300k.mp4",
    captions: "/courses/7-016-introductory-biology-fall-2018/dbe108853b3f5d9e8a806b7de1d13e52_SA8dRTq3qUA.vtt",
    start: 707.56,
    length: 197.036,
  },
  {
    name: "algorithms",
    video: "https://archive.org/download/MIT6.006F11/MIT6_006F11_lec05_300k.mp4",
    captions: "/courses/6-006-introduction-to-algorithms-fall-2011/ddc95d983ff2538c8a3f2b176023cf89_9Jry5-82I68.vtt",
    start: 124.286,
    length: 211.774,
  },
];

const cases = fileURLToPath(new URL("./cases/", import.meta.url));
const noisy = fileURLToPath(new URL("./noisy.py", import.meta.url));
mkdirSync(cases, { recursive: true });

const seconds = (time) => time.split(":").reduce((total, part) => total * 60 + Number(part), 0);

for (const { name, video, captions, start, length } of CLIPS) {
  const response = await fetch(`https://ocw.mit.edu${captions}`);
  if (!response.ok) throw new Error(`${name}'s captions: ${response.status}`);
  const text = (await response.text())
    .split(/\r?\n\r?\n/)
    .flatMap((block) => {
      const lines = block.split(/\r?\n/);
      const timing = lines.findIndex((line) => line.includes("-->"));
      if (timing < 0) return [];
      const at = seconds(lines[timing].split("-->")[0].trim());
      return at >= start && at < start + length ? lines.slice(timing + 1) : [];
    })
    .join(" ")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
  writeFileSync(`${cases}${name}.txt`, `${text}\n`);

  const clip = `${cases}${name}.f32`;
  if (!existsSync(clip)) {
    execFileSync("ffmpeg", ["-v", "error", "-ss", String(start), "-t", String(length), "-i", video, "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", clip], { stdio: "inherit" });
  }
  execFileSync(process.env.PYTHON ?? "python3", [noisy, clip, `${cases}${name}-noisy.f32`], { stdio: "inherit" });
  console.log(`${name}: ${text.split(" ").length} words\n  ${text.slice(0, 80)}…\n  …${text.slice(-60)}`);
}
