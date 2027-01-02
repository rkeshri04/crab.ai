"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { createEngine, type Engine } from "@/lib/transcription/engine";
import { downloadModel, modelState, removeModel } from "@/lib/transcription/modelFiles";
import { createPieceCutter, type Piece } from "@/lib/transcription/pieces";
import { createResampler } from "@/lib/transcription/resample";
import { deviceSupport } from "@/lib/transcription/support";

/** Plain controls around the engine. Each one replaces the result with what it did, as JSON. */
export function EvalScreen() {
  const engine = useRef<Engine | null>(null);
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);

  const loaded = async () => {
    if (!engine.current) {
      const created = createEngine();
      try {
        await created.load();
      } catch (error) {
        created.dispose();
        throw error;
      }
      engine.current = created;
    }
    return engine.current;
  };

  async function run(action: () => Promise<object>) {
    setBusy(true);
    setResult("");
    try {
      setResult(JSON.stringify(await action()));
    } catch (error) {
      setResult(JSON.stringify({ error: String(error) }));
    } finally {
      setBusy(false);
    }
  }

  const download = async () => {
    await downloadModel({ onProgress: (loadedBytes, total) => setResult(`Downloading ${Math.round((100 * loadedBytes) / total)}%`) });
    return { state: await modelState() };
  };

  const load = async () => {
    const start = performance.now();
    await loaded();
    return { loadMs: performance.now() - start };
  };

  /** A clip is raw 32-bit float samples, mono: 48 kHz if its name ends in .48k.f32, otherwise 16 kHz. Spanish if it starts with "spanish". */
  const transcribe = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    void run(async () => {
      const current = await loaded();
      const samples = new Float32Array(await file.arrayBuffer());
      const language = file.name.startsWith("spanish") ? "es" : "en";
      const rate = file.name.endsWith(".48k.f32") ? 48_000 : 16_000;
      // Fed as the microphone does it: in small chunks, through the resampler.
      const resampler = createResampler(rate);
      const cutter = createPieceCutter();
      const pieces: Piece[] = [];
      for (let at = 0; at < samples.length; at += 128) pieces.push(...cutter.push(resampler.push(samples.subarray(at, at + 128))));
      pieces.push(...cutter.push(resampler.flush()), ...cutter.flush());
      const texts: string[] = [];
      let skipped = 0;
      const start = performance.now();
      for (const piece of pieces) {
        if (piece.silent) skipped++;
        else texts.push(await current.transcribe(piece.samples, language));
      }
      return { text: texts.join(" "), seconds: (performance.now() - start) / 1000, audioSeconds: samples.length / rate, pieces: texts.length, skipped };
    });
  };

  const button = "rounded-md border px-3 py-2 disabled:opacity-50";
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-6">
      <h1 className="text-xl font-semibold">Speech model check</h1>
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={busy} onClick={() => run(async () => ({ ...(await deviceSupport({ inApp: false })) }))}>
          Check device
        </button>
        <button className={button} disabled={busy} onClick={() => run(download)}>
          Download model
        </button>
        <button className={button} disabled={busy} onClick={() => run(load)}>
          Load
        </button>
        <button className={button} disabled={busy} onClick={() => run(async () => ({ speedCheckMs: await (await loaded()).measure() }))}>
          Speed check
        </button>
        <button
          className={button}
          disabled={busy}
          onClick={() =>
            run(async () => {
              engine.current?.dispose();
              engine.current = null;
              return { disposed: true };
            })
          }
        >
          Dispose
        </button>
        <button
          className={button}
          disabled={busy}
          onClick={() =>
            run(async () => {
              await removeModel();
              return { state: await modelState() };
            })
          }
        >
          Remove model
        </button>
      </div>
      <label className="block">
        Transcribe a clip (.f32) <input type="file" accept=".f32" disabled={busy} onChange={transcribe} />
      </label>
      <output data-testid="result" aria-live="polite" className="block whitespace-pre-wrap break-words">
        {result}
      </output>
    </main>
  );
}
