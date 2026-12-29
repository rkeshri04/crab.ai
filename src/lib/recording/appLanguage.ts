// The languages the iOS app's speech plugin can transcribe.

import { findLanguage, type SpeechPlugin } from "@nextshell/speech/web";
import type { PluginHandle } from "@nextshell/web";
import { speechLocale, type LiveLanguage } from "./speechApi";

/** Find the language as the plugin names it: one already on the phone, else one to download. Null if there is neither. */
export async function appLanguage(speech: PluginHandle<SpeechPlugin>, language: LiveLanguage) {
  const found = await findLanguage(speech, language);
  // To download, the plugin would take any region if the user has none of their own in this language.
  return found?.needsDownload ? findLanguage(speech, speechLocale(language, navigator.languages)) : found;
}

/** Whether the app can transcribe a language right away. Without the plugin, or if it fails, it can't. */
export async function canAppTranscribe(speech: PluginHandle<SpeechPlugin> | null, language: LiveLanguage): Promise<boolean> {
  try {
    const found = speech && (await appLanguage(speech, language));
    return Boolean(found && !found.needsDownload);
  } catch (error) {
    console.warn("Couldn't ask the app about speech.", error);
    return false;
  }
}
