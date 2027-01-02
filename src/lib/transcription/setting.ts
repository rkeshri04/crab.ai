// What the Transcription setting shows: its state, from what is known, and the words for it.
import type { DownloadProblem, ModelState } from "./modelFiles";
import type { DeviceSupport, UnsupportedReason } from "./support";

/** A speed check that takes longer can't keep up with speech. */
export const SLOW_OVER_MS = 6_000;

/** "start" is a stored model that couldn't be loaded or run. */
export type SettingProblem = DownloadProblem | "start";

/** Phones and the iOS app don't get the row at all. */
type ShownReason = Exclude<UnsupportedReason, "app" | "phone">;

/** "default" is the browser's recognition chosen with the model stored; "absent" is the model not stored. */
export type SettingState =
  | { status: "default" | "absent" | "checking" | "ready" | "slow" }
  /** `total` is 0 until it is known. */
  | { status: "downloading"; loaded: number; total: number }
  | { status: "failed"; problem: SettingProblem }
  | { status: "unsupported"; reason: ShownReason };

/** The state when the page opens, or "hidden" where the setting isn't shown. */
export function initialState(support: DeviceSupport, preferred: boolean, model: ModelState): SettingState | "hidden" {
  if (!support.ok) {
    const { reason } = support;
    return reason === "app" || reason === "phone" ? "hidden" : { status: "unsupported", reason };
  }
  // A choice whose files the browser has since deleted is dropped.
  if (model !== "complete") return { status: "absent" };
  return { status: preferred ? "ready" : "default" };
}

export const checkedState = (ms: number): SettingState => ({ status: ms > SLOW_OVER_MS ? "slow" : "ready" });

/** The choice to keep on reaching a state, or null to leave what is kept. */
export function preferenceFor({ status }: SettingState): boolean | null {
  if (status === "ready") return true;
  if (status === "default" || status === "absent" || status === "slow" || status === "failed") return false;
  return null;
}

export const megabytes = (bytes: number) => Math.round(bytes / 1e6);

const PROBLEMS: Record<SettingProblem, string> = {
  "storage-full": "There isn't enough room to store the speech model. Free up some space, then try again.",
  network: "The download didn't finish. Check your connection, then try again.",
  "wrong-size": "The downloaded files weren't what was expected. Try again later.",
  start: "The speech model couldn't run on this laptop. Try again, or use the browser default.",
};

const REASONS: Record<ShownReason, string> = {
  browser: "This browser can't run the more accurate model.",
  graphics: "This laptop's graphics can't run the more accurate model.",
  storage: "There isn't enough free room for the more accurate model, which needs about 1 GB.",
};

export function describe(state: SettingState): string {
  switch (state.status) {
    case "default":
      return "Downloaded. Runs on this laptop, in English and Spanish.";
    case "absent":
      return "Runs on this laptop, in English and Spanish. A 570 MB download; 16 GB of memory recommended.";
    case "downloading":
      return state.total ? `${megabytes(state.loaded)} of ${megabytes(state.total)} MB` : "Starting the download…";
    case "checking":
      return "Checking how fast this laptop is…";
    case "ready":
      return "Ready on this laptop.";
    case "slow":
      return "This laptop is too slow to keep up with speech, so recordings use the browser default.";
    case "failed":
      return PROBLEMS[state.problem];
    case "unsupported":
      return REASONS[state.reason];
  }
}

/** What screen readers are told when the state changes. The same for the whole of a download. */
export function announcement(state: SettingState): string {
  if (state.status === "downloading") return "Downloading the speech model.";
  if (state.status === "default" || state.status === "absent" || state.status === "unsupported") return "";
  return describe(state);
}
