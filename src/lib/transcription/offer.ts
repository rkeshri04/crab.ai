// Whether a recording is transcribed by the speech model on this laptop, or by the browser.
import { publicEnv } from "@/lib/env";
import { modelState } from "./modelFiles";
import { offersAccurate, prefersAccurate } from "./preference";

/** Says whether a recording about to open uses the speech model. Decided before, so that no other one waits. */
export async function recordsAccurately(language: string, inApp: boolean): Promise<boolean> {
  if (inApp || !publicEnv.NEXT_PUBLIC_SPEECH_MODEL_URL || !offersAccurate(language) || !prefersAccurate()) return false;
  try {
    return (await modelState()) === "complete";
  } catch (error) {
    console.warn("Couldn't check for the speech model; the browser will transcribe.", error);
    return false;
  }
}
