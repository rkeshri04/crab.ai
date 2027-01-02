import { notFound } from "next/navigation";
import { EvalScreen } from "./EvalScreen";

// The switch is read when the page is asked for, not when the app is built.
export const dynamic = "force-dynamic";

/** Runs the speech model by hand, and for `pnpm eval:transcription`. 404 unless the server is started for it. */
export default function TranscriptionEvalPage() {
  if (process.env.TRANSCRIPTION_EVAL !== "TRUE") notFound();
  return <EvalScreen />;
}
