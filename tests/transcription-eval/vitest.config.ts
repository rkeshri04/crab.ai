import path from "node:path";
import { defineConfig } from "vitest/config";

const root = path.resolve(import.meta.dirname, "../..");

/** `pnpm eval:transcription`: runs the real speech model in a real browser. */
export default defineConfig({
  root,
  resolve: { alias: { "@": path.join(root, "src") } },
  test: {
    include: ["tests/transcription-eval/**/*.eval.ts"],
    environment: "node",
  },
});
