# Transcription evaluation

Runs the real speech model in Playwright's Chromium, on a production build, and prints word errors,
speed, memory and what was requested. It fails if a limit of the plan is missed. Needs macOS (for
`footprint`), ffmpeg, Python with `numpy`, and the [model's files](../../scripts/speech-model/README.md).
Run it with nothing else heavy running.

```zsh
PYTHON=.speech-model/venv/bin/python node tests/transcription-eval/prepare.mjs   # once: the clips, into cases/
pnpm eval:transcription                              # builds into .next-e2e/
TRANSCRIPTION_EVAL_SERVER=dev pnpm eval:transcription   # one clip against `next dev`
```

The clips are fed in at 48 kHz, as a microphone would; the run makes those copies (`*.48k.f32`) itself.
It uses ports 4520 and 5181. `cases/` holds the clips, what was heard and the report, and is not in git.

## By hand, in another browser

```zsh
node scripts/speech-model/serve.mjs
NEXT_PUBLIC_SPEECH_MODEL_URL=http://127.0.0.1:4520 pnpm build
TRANSCRIPTION_EVAL=TRUE pnpm exec next start -p 3100
```

Open <http://localhost:3100/transcription-eval>, press **Check device** and **Download model**, then
choose `cases/biology.f32`.
