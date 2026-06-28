import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";

// The renderer is a Chromium + Vite app — same case as the browser example. It
// consumes `react-native-tap` straight from source via an alias (no build step),
// which is what proves the same runtime embeds in an Electron renderer.
const tapSrc = fileURLToPath(new URL("../../src/index.ts", import.meta.url));
const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    plugins: [react()],
    resolve: {
      alias: { "react-native-tap": tapSrc },
      dedupe: ["react", "react-dom"],
    },
    server: {
      // Let Vite read ../../src, which lives outside this example's root.
      fs: { allow: [repoRoot] },
    },
  },
});
