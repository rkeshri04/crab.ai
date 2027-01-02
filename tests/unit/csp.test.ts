import { describe, expect, it } from "vitest";
import { buildCsp } from "@/lib/csp";

const csp = (options: { isDev: boolean; isHttps: boolean; speechModelUrl?: string }) =>
  buildCsp({ nonce: "n", supabaseUrl: "https://db.example", ...options });

const PRODUCTION =
  "default-src 'self'; " +
  "script-src 'self' 'nonce-n' 'strict-dynamic' https://challenges.cloudflare.com; " +
  "style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob: https://*.googleusercontent.com; " +
  "font-src 'self'; " +
  "connect-src 'self' https://db.example wss://db.example; " +
  "frame-src https://challenges.cloudflare.com; " +
  "object-src 'none'; " +
  "base-uri 'self'; " +
  "form-action 'self'; " +
  "frame-ancestors 'none'; " +
  "upgrade-insecure-requests";

describe("buildCsp", () => {
  it("upgrades requests in production over HTTPS only", () => {
    expect(csp({ isDev: false, isHttps: true })).toContain("upgrade-insecure-requests");
    expect(csp({ isDev: false, isHttps: false })).not.toContain("upgrade-insecure-requests");
    expect(csp({ isDev: true, isHttps: true })).not.toContain("upgrade-insecure-requests");
  });

  it("is unchanged without a speech model address", () => {
    expect(csp({ isDev: false, isHttps: true })).toBe(PRODUCTION);
  });

  it("allows the speech model's origin, its worker and WebAssembly, and nothing else", () => {
    const withModel = csp({ isDev: false, isHttps: true, speechModelUrl: "https://models.example:8443/some/path" });
    const expected = PRODUCTION.replace("https://challenges.cloudflare.com;", "https://challenges.cloudflare.com 'wasm-unsafe-eval';")
      .replace("wss://db.example;", "wss://db.example https://models.example:8443;")
      .replace("; upgrade-insecure-requests", "; worker-src 'self'; upgrade-insecure-requests");
    expect(withModel).toBe(expected);
    expect(withModel).not.toContain("'unsafe-eval'");
  });
});
