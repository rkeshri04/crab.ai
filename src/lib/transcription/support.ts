// Whether this device can run the speech model. Laptops and desktops only.
import { modelState } from "./modelFiles";

export type UnsupportedReason = "app" | "phone" | "browser" | "graphics" | "storage";

export type DeviceSupport = { ok: true } | { ok: false; reason: UnsupportedReason };

/** The room the model needs before it is downloaded. */
const MIN_FREE_BYTES = 1e9;

/** The part of WebGPU read here; TypeScript's DOM types don't have it. */
interface Gpu {
  requestAdapter(options?: { powerPreference: "high-performance" }): Promise<{
    features: ReadonlySet<string>;
    info?: { isFallbackAdapter?: boolean };
    isFallbackAdapter?: boolean;
  } | null>;
}

const unsupported = (reason: UnsupportedReason): DeviceSupport => ({ ok: false, reason });

/** Says whether accurate transcription can be offered, or the first reason why not. */
export async function deviceSupport({ inApp }: { inApp: boolean }): Promise<DeviceSupport> {
  if (inApp) return unsupported("app");
  // An iPad says it is a Mac, and only its touch points give it away.
  const { userAgent, maxTouchPoints } = navigator;
  if (/Android|iPhone|iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return unsupported("phone");

  const gpu = (navigator as Navigator & { gpu?: Gpu }).gpu;
  const adapter = await gpu?.requestAdapter({ powerPreference: "high-performance" }).catch(() => null);
  if (!adapter || typeof caches === "undefined") return unsupported("browser");
  if (adapter.info?.isFallbackAdapter || adapter.isFallbackAdapter || !adapter.features.has("shader-f16")) return unsupported("graphics");

  const { quota, usage = 0 } = (await navigator.storage?.estimate?.()) ?? {};
  if (quota !== undefined && quota - usage < MIN_FREE_BYTES && (await modelState()) !== "complete") return unsupported("storage");
  return { ok: true };
}
