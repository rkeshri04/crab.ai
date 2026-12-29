// Which recording a session of the iOS app's speech plugin belongs to. The app
// keeps this with the session and each piece of its text, so it outlives the page.

import type { FinalText, SpeechPlugin } from "@nextshell/speech/web";
import type { PluginHandle } from "@nextshell/web";
import { z } from "zod";
import type { FinalChunk } from "@/lib/validation";
import { elapsedSeconds } from "./transcriptBuffer";

// The app may still hold what an older version of the site gave it.
const ownerSchema = z.object({
  recordingId: z.string(),
  /** The chunk index of the session's first text. */
  firstChunkIndex: z.number(),
  /** When the session started, which its times count from. */
  sessionMs: z.number(),
  /** When the recording would have started had it never been interrupted. */
  startMs: z.number(),
});

/** Given to the plugin's `start` as the session's data. */
export type SpeechOwner = z.infer<typeof ownerSchema>;

/** Whose a session, a piece of text or a gap is. Null if it doesn't say. */
export const ownerOf = ({ data }: { data?: unknown }): SpeechOwner | null => ownerSchema.safeParse(data).data ?? null;

/**
 * A piece of the plugin's text as a chunk. The same piece always gets the same
 * index, so receiving it twice stores it once, and the order it arrives in
 * doesn't matter.
 */
export function toChunk(owner: SpeechOwner, { index, text, start, end }: Pick<FinalText, "index" | "text" | "start" | "end">): FinalChunk {
  const secondsAt = (seconds: number) => elapsedSeconds(owner.startMs, owner.sessionMs + seconds * 1000);
  return { chunk_index: owner.firstChunkIndex + index, transcript: text, start_time: secondsAt(start), end_time: secondsAt(end) };
}

/** The recording the app is transcribing right now, maybe started by a page that is gone. */
export async function runningRecording(speech: PluginHandle<SpeechPlugin>): Promise<SpeechOwner | null> {
  const running = await speech.call("getSession");
  return running && ownerOf(running);
}
