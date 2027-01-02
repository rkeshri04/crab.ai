# Plan: more accurate transcription on laptops

Status: **phases 2 to 7 built; phase 8 is next.** Hand checks, screenshot baselines and the full test run all wait for [phase 9](#phase-9-checks-baselines-and-release).

| Phase | What | State |
| --- | --- | --- |
| 1 | [Model files and configuration](#phase-1-model-files-and-configuration) | done |
| 2 | [The engine](#phase-2-the-engine) | built; hand check in phase 9 |
| 3 | [The setting](#phase-3-the-setting) | built; screenshots and hand check in phase 9 |
| 4 | [Microphone to pieces](#phase-4-microphone-to-pieces) | done |
| 5 | [Recording with it](#phase-5-recording-with-it) | built; hand check in phase 9 |
| 6 | [Live draft](#phase-6-live-draft) | built; hand check in phase 9 |
| 7 | [Spanish](#phase-7-spanish) | done |
| 8 | [Stop & Save in the browser's recognition](#phase-8-stop--save-in-the-browsers-recognition) | not started |
| 9 | [Checks, baselines and release](#phase-9-checks-baselines-and-release) | not started; only when the owner says so |

Goal: in Settings → Recording, a laptop user can choose a more accurate speech model
(Whisper large-v3-turbo) that is downloaded once and runs in their browser. The browser's
own recognition stays the default. No audio reaches our servers, and none is stored.

## How to work on this plan

**Do one phase per session, in order.** A phase may start only when the table above says the
one before it is done. Then:

1. Read `CLAUDE.md`, `docs/agents/index.md`, and here: this section, [Decisions](#decisions),
   [Words used here](#words-used-here), [Measured facts](#measured-facts) and **your phase only**.
   Each phase lists the other files to read.
2. Run `git status`. If there are changes you didn't make, ask before touching those files.
3. Build only what the phase lists. Names, file paths and numbers given here are decisions, not suggestions.
4. Run the narrow checks while working, then the phase's whole **Done when** list.
5. Update the matching `docs/agents/` file, the table above and the phase's **Result** line.
   Write measured numbers there, also bad ones.

**Stop and ask the owner** (don't pick an answer yourself) when:

- this plan contradicts the code, or an API here doesn't exist in the installed version;
- a phase's **Stop if** applies, or a check fails twice for a reason you can't explain;
- you would need something marked *owner* below, or a file outside the phase's list needs more than a small edit.

**Never, to get a check to pass:**

- change a limit, threshold or expected value in this plan, or skip, loosen or delete a test;
- raise a screenshot tolerance, or take a new baseline before following rule 6 of "Workflow" in `CLAUDE.md`;
- add a retry, a longer timeout or a `try/catch` that hides a failure you haven't explained;
- report a check as passed that didn't run. Say "not run" and why.

**Owner only.** Ask, and wait for the answer: adding the dependency (phase 1), uploading the model
or creating a bucket, deploying, committing, new screenshot baselines, real-browser checks marked *owner*.

**Left for [phase 9](#phase-9-checks-baselines-and-release), in every phase.** Hand checks (all marked *owner*
in a browser), new screenshot baselines and the full test run. Don't ask for them earlier, and don't start phase 9
until the owner says so. A phase counts as done, and the next may start, once the rest of its **Done when** list
passes. Where a screen changes, note which screenshots differ in the phase's **Result**. A *Stop if* that needs a
hand check is judged in phase 9.

## Words used here

| Word | Meaning |
| --- | --- |
| **engine** | The model running in a Web Worker, and the code that talks to it |
| **piece** | 5 to 12 seconds of microphone audio, cut at a quiet moment and transcribed in one go |
| **browser's recognition** | Today's `handleLiveTranscribe.ts` (Web Speech API) |
| **accurate mode** | A recording that uses the engine |
| **draft** | The browser's words for audio the engine hasn't finished yet (phase 6) |

## Decisions

| # | Question | Decision |
| --- | --- | --- |
| 1 | Model | Whisper large-v3-turbo, `q4f16`, and no other. Whisper small wasn't enough better than today. |
| 2 | Library | `@huggingface/transformers` **4.4.0**, exact version, loaded only inside the worker. |
| 3 | Where it is offered | Laptops and desktops whose browser has WebGPU with `shader-f16`. Never on phones, tablets or in the iOS app. |
| 4 | Languages | English and Spanish. Others use the browser's recognition, also when switched to during a recording. Spanish needs no other model, but is switched on only in phase 7. |
| 5 | Default | The browser's recognition. Nothing is downloaded before the user clicks Download. |
| 6 | Where the choice is kept | `localStorage` on that laptop, not the account: the model is on that laptop only. No database change in any phase. |
| 7 | The switch for us | `NEXT_PUBLIC_SPEECH_MODEL_URL`. Unset, the setting isn't shown, the security policy is exactly today's and nothing changes for users. It stays unset in production until phase 9. |
| 8 | Hosting | While building, a local server. For release, Cloudflare R2 (*owner*). Never Vercel or the git repository. |
| 9 | Audio | In memory only, and dropped once its piece has text. Never written to disk, uploaded or logged. |
| 10 | Saving text | Each piece is saved **once**, as one chunk, when its text is final. Saved chunks are never rewritten. |
| 11 | When the engine fails | The recording goes on with the browser's recognition, and the screen says so. A failure never ends a recording or loses saved text. |
| 12 | Hints (folder name, title) | Not in this plan. |
| 13 | Speaker labels, other models, storing audio | Not in this plan. |

This replaces decisions 1, 3 and 6 of
[the speech reliability plan](speech-reliability-implementation.md#decisions) for accurate mode
only: a model of our own, audio waiting in memory and a new dependency. They still hold for
the browser's recognition.

## Measured facts

On an M3 MacBook Air with 16 GB, in headless Chromium 159, English, on two
[clips](#the-clips) of about 3.5 minutes. "Noisy" has echo and noise added by
[a script](#noisy-copies). Word errors:

| Clip | Turbo | Firefox 162 | Chrome 159 |
| --- | --- | --- | --- |
| Biology, clear | 3.3% | 4.7% | 10.8% |
| Algorithms, clear | 3.5% | 5.0% | 22.2% |
| Biology, noisy | 6.1% | 13.3% | 38.1% |
| Algorithms, noisy | 17.2% | 29.5% | 53.0% |

- **The limits of this:** two speakers, made-up noise, one laptop. Audio was fed in directly, not
  through a microphone. Chrome was run with the app's own recorder code, and most of its errors are
  missing endings (see phase 8). Firefox's last figure was measured while other runs shared the laptop.
- **Speed:** 4.4 to 4.8 times faster than real time. The slowest piece took 2.4 s.
- **Loading:** about 2.5 s from local files.
- **Memory**, all browser processes added up, including 250 MB for an empty browser: 2.2 to 2.5 GB
  after transcribing, and 3.1 to 3.4 GB for a moment while loading. macOS counts some 300 to 430 MB
  twice, as it is shared between two processes.
- Without the settings in [the engine's options](#engine-options) it was 3.4 GB, and up to 4.2 GB.
- `storageBufferCacheMode: "disabled"` **crashes**. Use `"lazyRelease"`.
- Weights inside the decoder's nested graphs can't be loaded from a separate file, so
  [the split script](#splitting-the-model) leaves those in place.
- It works **without** cross-origin isolation. Don't add COOP or COEP headers.
- Two recognizers or models running at once slow each other down and give false results.
  **Run evaluations one at a time, with nothing else heavy running.**
- **Never tried:** in a Web Worker, in Firefox, Safari or Windows, on 8 GB, for longer than 7 minutes
  of audio, with a live microphone, in Spanish.

---

## Phase 1: model files and configuration

Nothing is visible to users, and nothing changes while the variable is unset.

**Read:** `src/lib/csp.ts`, `src/lib/env.ts`, `src/proxy.ts`, `tests/unit/csp.test.ts`,
`docs/agents/auth.md` (the security headers part only).

**First:** ask the owner to approve adding `@huggingface/transformers@4.4.0`. It brings
`onnxruntime-web` (used), and `onnxruntime-node` and `sharp` (not used by us, but installed:
about 500 MB in `node_modules`). Don't approve their install scripts in pnpm.

**Build**

| File | What |
| --- | --- |
| `package.json` | The dependency, exact version, no `^`. |
| `scripts/speech-model/split.py` | [The split script](#splitting-the-model), as given. |
| `scripts/speech-model/README.md` | How to create the files: the commands in the appendix. |
| `scripts/speech-model/manifest.mjs` | Writes `manifest.json` into the model folder: `{ "version": "turbo-q4f16-v1", "files": [{ "path": "config.json", "size": 1332 }, …] }`, every file except itself, paths relative and sorted. |
| `scripts/speech-model/serve.mjs` | Serves `.speech-model/` on `127.0.0.1:4520`, with Node's own modules only. GET and HEAD, `Access-Control-Allow-Origin: *`, a correct `Content-Length`. Refuses paths outside the folder. |
| `.gitignore` | `/.speech-model/` |
| `src/lib/env.ts`, `.env.example` | Optional `NEXT_PUBLIC_SPEECH_MODEL_URL`: a URL, empty counts as unset, without a trailing slash. |
| `src/lib/csp.ts`, `src/proxy.ts` | `buildCsp` takes an optional `speechModelUrl`. When set: `'wasm-unsafe-eval'` in `script-src`, its **origin** in `connect-src`, and `worker-src 'self'`. Never `'unsafe-eval'` in production. |

The model folder has this layout, and the address of a file is
`${NEXT_PUBLIC_SPEECH_MODEL_URL}/turbo-q4f16-v1/<path>`:

```
.speech-model/turbo-q4f16-v1/
  manifest.json  config.json  generation_config.json  preprocessor_config.json
  tokenizer.json  tokenizer_config.json
  onnx/encoder_model_q4f16.onnx          onnx/encoder_model_q4f16.onnx_data
  onnx/decoder_model_merged_q4f16.onnx   onnx/decoder_model_merged_q4f16.onnx_data
```

**Tests**

- `csp.test.ts`: without the address the policy is character for character what it is today
  (write this test before changing `csp.ts`); with it, exactly the three additions; a path in
  the address doesn't end up in the policy.
- A unit test of the variable: unset, empty, a trailing slash, not a URL.

**Done when**

- [x] The four `onnx/` files have the sizes [in the appendix](#splitting-the-model).
- [x] `curl -I` on the local server gives the right length for `encoder_model_q4f16.onnx_data`, and `curl --path-as-is` with `/../package.json` is refused.
- [x] `pnpm typecheck && pnpm lint && pnpm test` pass.
- [x] `git status` shows no model file.

**Result:** done on 2027-01-02. The four `onnx/` files have exactly the appendix sizes. The local server gives
370,006,528 for `encoder_model_q4f16.onnx_data` and answers 403 to `/../package.json`. Typecheck, lint and 1693
unit tests pass. The install scripts of `onnxruntime-node` and `protobufjs` are not approved. Not run: the model
itself (phase 2) and a production build.

---

## Phase 2: the engine

Downloads, keeps, loads, runs and removes the model. Still nothing visible to users.

**Read:** phase 1's files, `tests/planner-eval/` (the shape of an evaluation),
[the engine's options](#engine-options), [the clips](#the-clips), [scoring](#scoring).

**Build**, all in `src/lib/transcription/`:

| File | What |
| --- | --- |
| `modelFiles.ts` | The stored files, in the Cache API under `crab-speech-model`. `modelState()`: `"absent"`, `"partial"` or `"complete"`. `downloadModel({ onProgress, signal })`. `removeModel()`. |
| `protocol.ts` | The messages to and from the worker, as discriminated unions. Each request has an `id`, and each answer repeats it. |
| `engine.worker.ts` | The only file that imports the library. Handles `load`, `transcribe`, `measure`. |
| `engine.ts` | `createEngine()`: `load()`, `transcribe(samples, language)`, `measure()`, `dispose()`. |
| `support.ts` | `deviceSupport()`: `{ ok: true }` or `{ ok: false, reason }`. |

Rules for `modelFiles.ts`:

- The list of files comes from `manifest.json`. The model is complete only when every file is stored with its manifest size. Check this before each load, as browsers may delete stored files.
- **Stream** each file into the cache. Don't call `arrayBuffer()` or `blob()` on a download: that would hold 370 MB in memory.
- Progress counts bytes over all files. Cancelling keeps files that are finished, and the next download skips those. A file of the wrong size is deleted, and the download fails.
- Ask for `navigator.storage.persist()` when the download starts. A "no" isn't an error.
- A full disk (`QuotaExceededError`), no network and a wrong size are three different errors.
- Keep only the current version: remove files of others after a complete download.

Rules for the worker and `engine.ts`:

- `new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module", name: "speech-model" })`. Tests replace it by that name.
- The library must read the model **only** from our cache, through `env.useCustomCache` and `env.customCache` (`match` and `put`). A file that isn't there is an error, never a download. Nothing may be fetched from `huggingface.co` or a CDN such as `jsdelivr.net`.
- The library's runtime files, `ort-wasm-simd-threaded.asyncify.mjs` and `.wasm` (29 MB), must come from our own site. A script copies them from the installed package to `public/ort/<version>/` before `dev` and `build`; that folder is in `.gitignore`. Set `env.useWasmCache = false` and one thread.
- `transcribe` takes `Float32Array` samples at 16 kHz, transferred and not copied. Requests run one at a time, in order.
- Any error in the worker, and the worker dying, rejects **every** waiting request. Nothing may wait forever: a piece taking over 30 s counts as failed.
- `dispose()` terminates the worker. That is the only way to give the memory back.
- `measure()` runs [the speed check](#the-speed-check) and returns milliseconds.

`deviceSupport()` checks in this order, and gives the first reason that applies:

| Reason | When |
| --- | --- |
| `"app"` | In the iOS app. Passed in by the caller, from `useNative()`. |
| `"phone"` | The user agent has `Android`, `iPhone` or `iPad`, or is a Mac with `navigator.maxTouchPoints > 1` (an iPad) |
| `"browser"` | No `navigator.gpu`, no adapter, or no Cache API |
| `"graphics"` | A fallback adapter, or one without `shader-f16` |
| `"storage"` | `navigator.storage.estimate()` leaves under 1 GB, and the model isn't stored yet |

**The evaluation:** `pnpm eval:transcription`, in `tests/transcription-eval/`. It runs the **real**
engine in Playwright's Chromium (`channel: "chromium"`, headless, `--enable-unsafe-webgpu`) on
[the clips](#the-clips), and prints word errors, speed and memory. Its clips go in `cases/`, which
`.gitignore` lists as it does for the other evaluations. Cut them with the code of phase 4's table,
which you may write now as a pure function. It isn't part of `pnpm test`.

**Tests** (unit, with a fake cache and a fake worker): each state of the stored files; progress; cancel and carry on;
each of the three errors; a file deleted after a complete download; answers in order; a dead worker
rejecting everything; the 30 s limit; every reason of `deviceSupport()`.

**Done when**

- [x] `pnpm eval:transcription` gives at most: biology clear **4.0%**, algorithms clear **4.5%**, biology noisy **8.0%**, algorithms noisy **20.0%**.
- [x] Speed is at least 3 times real time, and memory after transcribing is at most 2.8 GB, added up as in [Measured facts](#measured-facts).
- [x] After `dispose()`, memory is back within 400 MB of the empty browser.
- [x] The evaluation records every request the page and the worker make: only our own site and the model's address.
- [x] It works on a **production** build (`pnpm build`), with the real security policy and no violation in the console. Workers are bundled differently in `pnpm dev`, so check both.
- [x] `pnpm typecheck && pnpm lint && pnpm test` pass.
- [ ] *Owner:* the evaluation page opened in Firefox and in Safari transcribes one clip. Give the owner the steps.

#### By hand (owner)

Still to be done. Run each command in the repository's folder:

1. `node scripts/speech-model/serve.mjs`, and leave it running.
2. In another terminal: `NEXT_PUBLIC_SPEECH_MODEL_URL=http://127.0.0.1:4520 pnpm build`
3. `TRANSCRIPTION_EVAL=TRUE pnpm exec next start -p 3100`

Then in each browser open <http://localhost:3100/transcription-eval>. Press **Check device** (expect `{"ok":true}`),
then **Download model** (expect `"complete"`), then choose `tests/transcription-eval/cases/biology.f32` (expect the
lecture's text after a minute or so).

- [ ] Firefox transcribes the clip.
- [ ] Safari transcribes the clip.

**Stop if** a number above isn't met, or it fails in both Firefox and Safari. Report what you
measured. The owner then decides whether the rest is worth building.

**Result:** built on 2027-01-02, measured on the M3 MacBook Air, production build, Chromium 159.

| Clip | Word errors (limit) | Speed |
| --- | --- | --- |
| Biology, clear | 3.0% (4.0%) | 4.6x |
| Algorithms, clear | 3.5% (4.5%) | 4.3x |
| Biology, noisy | 6.1% (8.0%) | 4.4x |
| Algorithms, noisy | 17.8% (20.0%) | 4.8x |

- **Skip rule changed**, as the owner chose: only near-silent pieces are skipped (see phase 4's table). Skipping what
  didn't stand 3 times above the noise dropped 8.8 s of speech from noisy biology, which then had 13.0% word errors.
  No piece of these clips is near-silent, so what the model writes for silence or a noisy pause is untested.
- **Early cut left out**, as phase 4's *Stop if* says: with it (and the old skip rule), noisy biology and algorithms
  both had 21.0%, and algorithms ran at 2.8x real time.
- Memory (`footprint`, one process at a time): 238 MB empty, 2,296 MB after transcribing, 323 MB after `dispose()`.
  Loading takes 4.1 s, the speed check 2,236 ms. Peak while loading was not measured.
- Requests went only to the app and the model's address. No console or policy message. The worker has no policy of
  its own, as its script skips the proxy.
- `next dev`, biology clear only (before the skip rule changed): 3.0%, 4.1x, but **3,447 MB** after transcribing, over the limit.
- The 30 s limit is for a piece; loading and the speed check get 120 s.
- Not run: Firefox, Safari ([by hand](#by-hand-owner)).

---

## Phase 3: the setting

**Read:** `docs/agents/settings-theme.md`, `src/app/(app)/settings/RecordingSection.tsx`,
`src/components/settings/` (`RecordingSettings`, `SettingsSection`, `SaveStatus`),
`tests/e2e/settings.spec.ts`, `src/components/settings/DataSettings.tsx` (for `useNative`).

Until phase 5 the choice has no effect on recordings. That is fine, because the variable is unset in production.

**Build**

| File | What |
| --- | --- |
| `src/lib/transcription/preference.ts` | Reads and writes `localStorage["crab-transcription"]`: `"accurate"` or nothing. Blocked storage counts as the default and never throws. |
| `src/lib/transcription/setting.ts` | Pure: the state below from what is known, and the words for it. |
| `src/lib/transcription/useTranscriptionSetting.ts` | Connects it to the engine. |
| `src/components/settings/TranscriptionSetting.tsx` | The row, presentational, under "Default language". |

The setting is titled **Transcription** and shows both choices as radio options, **Browser default** ("Works right
away. Nothing to download.") and **More accurate**. The selected one is what recordings use. The state, its words and
its buttons are inside **More accurate**:

| State | Description | Buttons | More accurate |
| --- | --- | --- | --- |
| Not downloaded | Runs on this laptop, in English. A 570 MB download; 16 GB of memory recommended. | Download | disabled |
| Downloaded, not chosen | Downloaded. Runs on this laptop, in English. | Remove download | can be selected |
| Downloading | 120 of 570 MB, and a progress bar | Cancel | disabled |
| Checking | Checking how fast this laptop is… | none | not yet selected |
| Ready | Ready on this laptop. | Remove download | selected |
| Too slow | This laptop is too slow to keep up with speech, so recordings use the browser default. | Remove download, Check again | disabled |
| Failed | What went wrong, in words for each error of phase 2 | Try again | disabled |
| Not supported | The reason from `deviceSupport()` in plain words | none | disabled |

- `"accurate"` is stored only once the state is **Ready**. Too slow, failed and removed store the default.
- **Too slow** means over **6,000 ms** in [the speed check](#the-speed-check).
- On a phone and in the iOS app the row isn't shown at all.
- The server can't know any of this: render nothing that depends on it before hydration (`useIsClient`), and don't let the page jump.
- Leaving the page cancels a download; coming back shows what is stored. Two tabs must not download twice: use `navigator.locks`.
- The engine is disposed after the check. It must not stay in memory while the user is in Settings.
- Progress is a `progressbar` with its value, and is announced at the start, at the end and on failure, not for each MB. Everything works by keyboard and at 390 px.

**Tests**

- Unit: every row of the table; what is stored in each case; blocked storage.
- `tests/e2e/transcription-setting.spec.ts`. Add `NEXT_PUBLIC_SPEECH_MODEL_URL` to the web server in `tests/playwright.config.ts`, answer that address with `page.route` and a tiny manifest, and replace `navigator.gpu` and the `"speech-model"` Worker with `addInitScript`, as `support/app.ts` does for speech. Cover: download to ready; cancel and carry on; a failed download; too slow; remove; not supported; a reload keeping the choice; keyboard and 390 px; the row missing in the iOS app.

**Done when**

- [ ] Those tests, `settings.spec.ts` and the full verification pass.
- [ ] The Settings screenshots: follow rule 6 in `CLAUDE.md`, show the owner the new row, and wait for a yes before taking a baseline.
- [ ] *Owner:* in real Chrome, with the local server running: download, ready, reload, still ready, remove.

**Result:** built on 2027-01-02.

- The new browser spec and `settings.spec.ts` pass on desktop.
- Screenshots: no baseline taken. With `NEXT_PUBLIC_SPEECH_MODEL_URL` now set for the browser tests, the
  Settings screenshot gains the row (81 px on desktop, more on mobile), reading "This browser can't run
  the more accurate model.", as the tests run without graphics. A pixel check showed nothing else changes.
- The row has since become two radio options, so its height differs from the figures above.
- `modal-new-recording` also differs on both sizes: the languages are one row. A pixel check showed the
  rest of the dialog unchanged, only moved with its height. No baseline taken.
- The mobile Settings screenshot already fails without this work: 2,092 px high against the baseline's 2,078 px.
- With the address unset, desktop Settings matches its baseline exactly.
- Not run: real Chrome with the real model (*owner*).

---

## Phase 4: microphone to pieces

Turns the microphone into pieces. Not connected to recordings yet.

**Read:** `src/lib/recording/micLevel.ts`, `tests/unit/stall.test.ts`.

**Build**, in `src/lib/transcription/`:

| File | What |
| --- | --- |
| `resample.ts` | Pure, streaming: any sample rate to 16 kHz mono, with a low-pass filter. Chunk borders must not click. |
| `pieces.ts` | Pure, streaming: samples in, pieces out. |
| `capture.ts` | The microphone, through an `AudioWorklet`: `open()`, `pause()`, `close()`. |
| `public/worklets/capture.js` | The worklet: passes samples on, nothing else. |

How `pieces.ts` cuts. These are the numbers that were tested:

| Rule | Value |
| --- | --- |
| Never shorter than | 5 s, except the last piece |
| Never longer than | 12 s |
| Where | The quietest 200 ms between 5 and 12 s, looked for in steps of 50 ms. The cut is in its middle. |
| Cut early | From 5 s on, as soon as 400 ms have been quiet: below the level `createSpeechDetector()` calls speech. Evaluated in phase 2 and left out: see its Result. |
| Overlap | None. Every sample is in exactly one piece. |
| A near-silent piece | Skipped only if all its 200 ms windows are below `MIN_SPEECH_LEVEL` (`micLevel.ts`). Not judged against the room's noise. |

- Each piece has its samples, and its start and end in samples since `open()`.
- Don't create the `AudioContext` with a fixed `sampleRate`: some browsers refuse to connect a microphone of another rate. Use its own rate and `resample.ts`.
- Ask for the microphone as `micLevel.ts` does (`{ audio: true }`). Don't turn browser processing off; that wasn't tested.
- A microphone that is unplugged is reported, and `open()` can be called again.

**Tests:** unit tests for a tone surviving resampling from 44.1 and 48 kHz within 1% of its level, the same result whatever the chunk sizes;
pieces adding up to the input exactly; each rule of the table; 10 minutes of noise without a pause; silence; a very short recording.

**Done when**

- [x] `pnpm eval:transcription`, now through `resample.ts` and `pieces.ts` from 48 kHz audio fed in small chunks, still meets phase 2's limits.
- [x] No piece with words in the reference text is skipped, on all four clips.
- [x] The full verification passes.

**Stop if** the early cut makes any clip worse by over 1 point. Leave it out and say so.

**Result:** done on 2027-01-02, production build, Chromium 159. The early cut stays left out, as decided in phase 2.

| Clip | Word errors (limit) | Speed | Pieces skipped |
| --- | --- | --- | --- |
| Biology, clear | 3.6% (4.0%) | 4.7x | 0 of 22 |
| Algorithms, clear | 2.3% (4.5%) | 4.3x | 0 of 26 |
| Biology, noisy | 6.1% (8.0%) | 4.5x | 0 of 23 |
| Algorithms, noisy | 17.3% (20.0%) | 4.9x | 0 of 23 |

- The 48 kHz clips are made from the 16 kHz ones, so they hold nothing above 8 kHz. That the resampler removes
  higher pitches is covered by a unit test only.
- Memory: 233 MB empty, 2,338 MB after transcribing, 337 MB after `dispose()`.
- `capture.ts` was also run once with Chromium's fake microphone on the production build: pieces came out, before
  and after a pause, with no console or policy message. A real microphone, Firefox and Safari: not run.
- The proxy skips `worklets/`, as it does `ort/`.

---

## Phase 5: recording with it

**Read:** `docs/agents/recording.md` (whole), `src/lib/recording/recorder.ts`,
`handleLiveTranscribe.ts` (the interfaces, `stop` and `finishRecognition`), `transcriptBuffer.ts`,
`src/components/recordings/RecordingSession.tsx`, `RecordingStatus.tsx`, `tests/unit/recorder-marks.test.ts`.

**Build** `src/lib/recording/accurateTranscribe.ts`. It implements **`LiveTranscribeSession`**, and takes the
same options as `handleLiveTranscribe` plus `engine` and `onFinishing`. So `recorder.ts` only chooses
which of the two to call, and everything around it (chunks, upload, marks, sleep, gaps) stays as it is.

| Situation | What happens |
| --- | --- |
| Start | The microphone opens at once and pieces wait in memory while the engine loads. `onListening` is called when audio arrives. |
| A piece has text | `saveSegment` with its times on the recording's clock, then `onTextUpdate`. Paragraphs follow `startsParagraph()`. Empty text saves nothing. |
| Order | Pieces are saved in the order spoken, always. |
| Mute | The current piece ends and is transcribed; the microphone is released. Unmuting opens it again. |
| Sleep (`restart`) | As mute and unmute. The recorder reports the gap itself. |
| Language changed to one not offered | The current piece is finished in the old language, then the browser's recognition takes over. Changing back returns to the engine. |
| The engine fails, or over **60 s** of audio waits | Switch to the browser's recognition for the rest of the recording, by starting `handleLiveTranscribe` with `earlier` set to the time and text so far. Audio that was waiting is reported through `onOutage`. |
| No microphone, or blocked | The same `onProblem` values as today |
| `micSample`, `disconnected`, `reconnected` | Passed on to the browser's recognition while it is in use, otherwise nothing: the engine doesn't need the network. |
| `stop()` | The last piece is cut, and it waits until **every** piece has text. No time limit, as the audio is ours. |
| The recording ends | The engine is disposed, also after leaving or an error. |

On screen:

- While the engine loads: "Getting the speech model ready. You're already being recorded."
- After a switch: "The speech model stopped working, so your browser is transcribing. It may be less accurate."
- After Stop & Save, while pieces wait: "Finishing your transcript: about 20 seconds of audio left", and a button **Save without the rest**. The button saves at once, and the audio left is dropped.
- `LiveSession` gets `accurate?: boolean`, decided once in `DashboardScreen` and `RecoveryProvider` before the recording opens: the choice is stored, the files are complete, the language is offered, and it isn't the iOS app. If not, the recording starts as today and doesn't wait.
- The browser's language pack isn't offered for such a recording.

**Tests**

- `tests/unit/accurate-transcribe.test.ts`, with fake timers, engine and capture: **every row of the first table**; times after a resume; failing at each moment (loading, between pieces, during a piece, while stopping); Save without the rest; nothing saved twice.
- `tests/e2e/accurate-recording.spec.ts` with the fakes of phase 3: record, save and read it; an engine failing midway; slow pieces at Stop & Save, and the button; muting; an unsupported language; reloading halfway and recovering.
- The unchanged tests `speech.test.ts`, `stall.test.ts`, `recorder-marks.test.ts` and `recording.test.ts` prove that today's path is the same. **If one of them needs a change, stop and ask.**

**Done when**

- [x] Those, plus `recording.spec.ts`, `reliability.spec.ts`, `recovery.spec.ts`, `marks.spec.ts`, `live-transcript.spec.ts` and `wake.spec.ts`, and the full verification pass.
- [ ] *Owner:* in real Chrome, record 5 minutes of a talk played aloud, press Stop & Save right after a sentence, and check that it is there.

**Result:** built on 2027-01-02.

- The new unit tests (24) and browser tests (5) pass, as do the six listed specs and `transcription-setting.spec.ts`
  (desktop), and the full verification (1,761 unit tests). The four tests of today's path are unchanged.
- The owner's real-Chrome check: not run. No screenshot baseline was taken; no screen differs unless the model is in use,
  and `visual.spec.ts` was not run.
- Beyond the table: `onModel` tells the screen that the model is loading or has failed; `RecordingSession` passes the
  engine in (`createEngine`), so that `recorder.ts` loads no settings; the fakes of phase 3 moved to
  `tests/e2e/support/speechModel.ts`.
- A change to a language the model doesn't offer waits for the pieces in memory before the browser starts, which keeps
  the text in order. Speech in that wait is lost, and reported as a gap from 3 s.
- A model that fails during Stop & Save reports the gap on a screen that then closes.


---

## Phase 6: live draft

Without this, text appears up to about 15 seconds after it is said. Here the browser's words show at once, and the
engine's replace them.

**Read:** phase 5's files, `TranscriptArea.tsx`.

- In accurate mode `handleLiveTranscribe` runs as well, with its own callbacks. Its text is **shown** as the interim text of `onTextUpdate` and isn't saved.
- When a piece has text, the draft up to that piece's end disappears. Draft words belong to the time they were first heard. A word shown twice for a moment is acceptable; a final word going missing isn't.
- If a piece fails, or is dropped by **Save without the rest**, the draft for its time **is** saved in its place, as that piece's only chunk. Then it isn't reported as a gap.
- Problems, stalls and retries of the draft are never shown, and never affect the engine.
- In Chrome the draft sends audio to Google, as the default does. So the setting must not claim that nothing leaves the laptop. The privacy page already covers the browser's recognition.
- Firefox runs its own model for the draft. Two models share the laptop there, which slowed things down badly in tests. Measure it.

**Tests:** unit tests for replacing by time, a late draft, a draft behind by 30 s, a failed piece, and a draft that
never works; browser tests for the draft being replaced and for a failed piece keeping it.

**Done when**

- [x] Those, the specs of phase 5 and the full verification pass.
- [ ] *Owner:* 5 minutes in real Chrome and in Firefox. Give them a way to read how far behind the engine was.

**Stop if** the engine gets over 20 s behind in a browser. Propose turning the draft off there, and ask.

**Result:** built on 2027-01-02.

- The unit tests (8 for the draft in `accurate-transcribe.test.ts`, 2 in `draft-words.test.ts`), the two new browser
  tests, the specs of phase 5 and `transcription-setting.spec.ts` (desktop) and the full verification (1,771 unit
  tests) pass.
- The owner's 5 minutes in Chrome and Firefox: not run, so how far behind the engine gets with a draft, and the
  *Stop if*, are not judged. To read it, open the browser console: each piece logs
  `Speech model: N s behind (most so far M s)`, counted from the end of the piece to its text.
- No screenshot baseline was taken, and `visual.spec.ts` was not run; a screen differs only while the model is in use.
- The draft's words are timed by their place in its text, so a revised word can show twice, or one at a piece's
  border can be saved with the next piece.
- The setting's words are unchanged: "Runs on this laptop" is about the model and claims nothing about the audio.

---

## Phase 7: Spanish

Add two clips to the evaluation, clear and noisy, of a Spanish speaker with captions written by a person.
Ask the owner to agree on the source. Spanish is offered only if the clear clip has at most **8%** word errors. Otherwise it stays off.

**Result:** done on 2027-01-02. Spanish is offered.

- Source, agreed by the owner: Tomás Saraceno, "Would you live in a floating city in the sky?" (TED 2017, CC BY-NC-ND,
  Argentine speaker), 4 s to 204.4 s, 538 words, with TED's Spanish captions.
- `pnpm eval:transcription`, production build, Chromium 159: **3.0%** word errors clear, **15.9%** noisy (no limit).
  3.5x and 3.0x real time, slower than English (4.3 to 4.8x), and the noisy clip is at the 3x limit. No piece skipped.
  The four English clips passed (3.6%, 2.3%, 6.1%, 17.3%); 2,584 MB after transcribing.
- Scoring for Spanish: the first three steps, then "cero" to "diez" become digits and "eh" and "em" are dropped.
- The limits of this: one rehearsed talk, one speaker and accent, no live microphone. Switching between English and
  Spanish during a recording is tested with a fake engine only.
- The Settings row now says "in English and Spanish". No screenshot baseline was taken and `visual.spec.ts` was not
  run; the row shows only with the model's URL set.

---

## Phase 8: Stop & Save in the browser's recognition

Independent of the others. It may be done at any time.

**What was seen:** in headless Chrome, fed directly, recognition fell further behind over 3.5 minutes: 5 to
90 s. `finishRecognition()` in `handleLiveTranscribe.ts` waits `LAST_WORDS_TIMEOUT_MS` (3 s) and then drops the
recognizer, so audio it hadn't reached was lost. Words already on screen are kept. Firefox kept up.
Runs of 90 s in Chrome kept up too. **It hasn't been seen with a real microphone.**

1. *Owner:* in real Chrome, record a talk played aloud for 5 minutes. Note how many seconds the text is behind, and whether the last sentence is saved.
2. **If it keeps up, change nothing.** Write the result here and close the phase.
3. If it doesn't: on Stop & Save, keep the recognizer running while results still arrive, and stop it once none has come for 3 s. Show "Finishing your transcript…" and **Save without the rest**. Calling `stop()` first doesn't help: Chrome then drops what it hasn't reached. The microphone stays open meanwhile, so say so on screen, and fix the recording's length at the moment of the press. Plan the details with the owner first.

**Result:** —

---

## Phase 9: checks, baselines and release

Last, and only when the owner says so.

**1. Hand checks**, all *owner*. Write the steps for each, then record what was seen:

- Phase 2: the evaluation page transcribes a clip in Firefox and in Safari ([steps](#by-hand-owner)).
- Phase 3: in real Chrome with the local server, download, ready, reload, still ready, remove.
- Phase 5: record 5 minutes of a talk played aloud, press Stop & Save right after a sentence, and check that it is there.
- Phase 6: 5 minutes in real Chrome and in Firefox, with a way to read how far behind the engine was.
- Phase 8: its step 1, then its step 2 or 3.
- Android with **Desktop site** on is offered the model, as it looks like Linux. Rule it out in `deviceSupport()`.

**2. Real use**, mostly *owner*. Write the steps, then fill in the table:

| Check | Chrome | Firefox | Safari | Windows |
| --- | --- | --- | --- | --- |
| Download, reload, still ready | | | | |
| 60 minutes: text keeps up, memory doesn't grow by over 500 MB | | | | |
| The tab hidden for 10 minutes | | | | |
| The laptop asleep for 2 minutes | | | | |
| Unplugged from power | | | | |
| An 8 GB laptop: loads and records 10 minutes | | | | |
| A real classroom | | | | |

A browser that fails is ruled out in `deviceSupport()` with its own reason and test. If 8 GB fails, the
description says "needs", not "recommended", and the owner decides what else to do.

**3. Screenshots and the full run.** Follow rule 6 in `CLAUDE.md` for every screenshot the phases noted, and take
baselines only after the owner's yes. Then `pnpm eval:transcription`, the full verification, `pnpm e2e` and
`pnpm e2e:app`.

**4. Release**

1. *Owner:* create an R2 bucket with a public address, allow GET from our site in its CORS rules, and upload the folder with a long `Cache-Control`. Check R2's current free limits first.
2. Update the privacy page (the model runs on the laptop, audio stays in memory), `docs/agents/recording.md` (split it if it goes over about 250 lines), `settings-theme.md`, `index.md`, and `docs/architecture.md`, as this is a major piece.
3. Suggest the full `pnpm e2e` to the owner.
4. *Owner:* set the variable in production and deploy. Unsetting it takes the feature back at once: recordings then start as today.

**Result:** —

---

# Appendix

## Splitting the model

The source is `onnx-community/whisper-large-v3-turbo` on Hugging Face (MIT), at revision
`20ccdf3fb3c2a33b7f66a4da0ce50b4b1c2db0c0`. Needed: the five `.json` files of phase 1's
layout, `onnx/encoder_model_q4f16.onnx` and `onnx/decoder_model_merged_q4f16.onnx`. Download them to
`.speech-model/source/` from `https://huggingface.co/<repository>/resolve/<revision>/<path>`, and copy the
`.json` files over unchanged. In zsh, a list of files in one variable isn't split into words: use an array.

Run with Python 3 in a virtual environment inside `.speech-model/`, with `onnx==1.24.0`:

```python
"""Moves a model's top-level weights into a file beside it, so browsers can load them without an extra copy.

The weights don't change. Those inside nested graphs stay: onnxruntime-web can't read them from a separate file.
"""
import os
import sys

import onnx
from onnx.external_data_helper import set_external_data

source, target = sys.argv[1:]
for name in ("encoder_model_q4f16", "decoder_model_merged_q4f16"):
    model = onnx.load(f"{source}/onnx/{name}.onnx")
    data_name = f"{name}.onnx_data"
    offset = 0
    with open(f"{target}/onnx/{data_name}", "wb") as data:
        for tensor in model.graph.initializer:
            if not tensor.HasField("raw_data") or len(tensor.raw_data) < 1024:
                continue
            raw = tensor.raw_data
            padding = -offset % 4096
            data.write(b"\0" * padding + raw)
            offset += padding
            set_external_data(tensor, data_name, offset=offset, length=len(raw))
            tensor.ClearField("raw_data")
            offset += len(raw)
    onnx.save(model, f"{target}/onnx/{name}.onnx")
```

This code, run as written, gives these sizes in bytes, and the result was checked to work. Any other size means something
went wrong.

| File | Size |
| --- | --- |
| `encoder_model_q4f16.onnx` | 485,112 |
| `encoder_model_q4f16.onnx_data` | 370,006,528 |
| `decoder_model_merged_q4f16.onnx` | 7,812,927 |
| `decoder_model_merged_q4f16.onnx_data` | 185,788,928 |

## Engine options

What was tested. Every line matters for memory:

```ts
pipeline("automatic-speech-recognition", "turbo-q4f16-v1", {
  device: "webgpu",
  dtype: { encoder_model: "q4f16", decoder_model_merged: "q4f16" },
  use_external_data_format: true,
  session_options: {
    extra: { session: { use_device_allocator_for_initializers: "1" } },
    executionProviders: [{ name: "webgpu", storageBufferCacheMode: "lazyRelease" }],
  },
});
// For each piece:
await transcriber(samples, { language: "en", task: "transcribe" });
```

Run 5 s of silence through it once after loading: the first run is slower.

## The speed check

12 s of quiet made-up noise and a fixed 45 tokens, so that it needs no recording and always does the same work.
Run it twice and keep the second time. The M3 MacBook Air takes about 2,150 ms.

```ts
let seed = 1;
const noise = Float32Array.from({ length: 12 * 16_000 }, () => {
  seed = (seed * 16_807) % 2_147_483_647;
  return (seed / 2_147_483_647 - 0.5) * 0.02;
});
await transcriber(noise, { language: "en", task: "transcribe", min_new_tokens: 45, max_new_tokens: 45 });
```

## The clips

From MIT OpenCourseWare, with captions written by people. They stay out of git.

| Case | Video | Start, length (s) | Captions, on `https://ocw.mit.edu` |
| --- | --- | --- | --- |
| Biology | `https://archive.org/download/MIT7.016F18/MIT7_016F18_lec11_300k.mp4` | 707.56, 197.036 | `/courses/7-016-introductory-biology-fall-2018/dbe108853b3f5d9e8a806b7de1d13e52_SA8dRTq3qUA.vtt` |
| Algorithms | `https://archive.org/download/MIT6.006F11/MIT6_006F11_lec05_300k.mp4` | 124.286, 211.774 | `/courses/6-006-introduction-to-algorithms-fall-2011/ddc95d983ff2538c8a3f2b176023cf89_9Jry5-82I68.vtt` |

```bash
ffmpeg -ss 707.56 -t 197.036 -i <video> -vn -ac 1 -ar 16000 -f f32le biology.f32
```

The reference text is every caption that starts inside that stretch, joined with spaces: 362 and 400 words after
normalizing. The first begins "So let me just give you some examples" and ends "this voltage difference." The second begins
"Now Logan has six runways." and ends "remove from this data structure."

### Noisy copies

Echo of 0.8 s that is louder than the voice, and noise 10 dB below it. Needs `numpy`.

```python
import sys

import numpy as np

source, target = sys.argv[1:]
random, rate = np.random.default_rng(7), 16000
clear = np.fromfile(source, dtype=np.float32)
n = int(rate * 0.8)
echo = random.standard_normal(n) * 10 ** (-3 * (np.arange(n) / rate) / 0.8)
echo[: int(0.005 * rate)] = 0
echo *= 10 ** (3 / 20) / np.sqrt((echo**2).sum())
echo[0] = 1
size = len(clear) + n
heard = np.fft.irfft(np.fft.rfft(clear, size) * np.fft.rfft(echo, size), size)[: len(clear)]
noise = np.fft.rfft(random.standard_normal(len(clear)))
noise /= np.sqrt(np.maximum(np.fft.rfftfreq(len(clear), 1 / rate), 60))
noise = np.fft.irfft(noise, len(clear))
energy = (heard[: len(heard) // 1600 * 1600].reshape(-1, 1600) ** 2).mean(1)
speech = np.sqrt(energy[energy > np.median(energy) * 0.3].mean())
mixed = heard + noise / noise.std() * speech * 10 ** (-10 / 20)
(mixed / np.abs(mixed).max() * 0.5).astype(np.float32).tofile(target)
```

## Scoring

Word errors are the substitutions, insertions and deletions of the best alignment (edit distance over words), divided by
the words of the reference. Both texts are first normalized the same way, in this order:

1. Lower case; curly apostrophes become straight.
2. Commas between digits are removed. `10^-5` and its spoken forms become "10 to the negative fifth".
3. Everything except letters, digits, apostrophes and spaces becomes a space.
4. Written the same way: "one/a hundred (and) fifty" is `150` and "… forty" is `140`; "non equilibrium" is "nonequilibrium"; "mono valent" is "monovalent"; "exo plasm" is "exoplasm"; "5th" is "fifth".
5. "ok" becomes "okay"; "zero" to "ten" become digits; "um" and "uh" are dropped.

**Don't add rules to get a better number.** For Spanish, add only its own number words and fillers, and say which.
The captions leave out some words that were said ("okay", false starts), so no engine reaches 0%.
