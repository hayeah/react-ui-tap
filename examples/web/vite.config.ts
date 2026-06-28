import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Resolve the library straight from source — no build step. This is what proves
// the same `react-native-tap` runtime embeds in a plain browser app: Vite/esbuild
// transpiles the TS in ../../src on the fly.
const tapSrc = fileURLToPath(new URL("../../src/index.ts", import.meta.url));
const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "react-native-tap": tapSrc },
    // The aliased source imports `react`; dedupe so there's exactly one copy.
    dedupe: ["react", "react-dom"],
  },
  server: {
    // Allow Vite to read ../../src, which lives outside this example's root.
    fs: { allow: [repoRoot] },
  },
});
