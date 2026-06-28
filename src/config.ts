// Single-env-var config for the app side. Vendored from hayeah-ts/config, trimmed
// to be bundler-safe: a JSON literal only — no `fs`, no file paths.
//
// Sources, in order of precedence (first defined wins):
//   - an explicit `raw` string passed to `tapConfig()`
//   - `process.env.EXPO_PUBLIC_REACT_UI_TAP_CONFIG` — Metro/Expo inlines this into the bundle
//   - `process.env.REACT_UI_TAP_CONFIG`             — Node / Electron-main / SSR
//
// One exported value can drive both the app and the `react-ui-tap` CLI:
//
//   export REACT_UI_TAP_CONFIG='{"relayURL":"http://localhost:9876","session":"myapp-ios"}'
//   EXPO_PUBLIC_REACT_UI_TAP_CONFIG="$REACT_UI_TAP_CONFIG" expo start --ios
//
// Browser & Electron-renderer (Vite) have no `process` global, so env reads return
// nothing there and never throw. Those apps either pass config explicitly to
// `tap.setup()` or hand the parsed env in themselves, e.g.
//
//   tap.setup({ store }, { ...tapConfig(import.meta.env.VITE_REACT_UI_TAP_CONFIG), action: runInAction })
//
// `import.meta` is intentionally NOT referenced here — keeping it out leaves this
// module safe for Metro/Hermes, which don't universally support `import.meta`.

import type { TapSetupConfig } from "./Tap";

// `process` exists in RN (Metro injects EXPO_PUBLIC_* values) and in Node/Electron-main,
// but not in a browser/Vite bundle. `typeof` guards keep this safe everywhere.
declare const process: { env?: Record<string, string | undefined> } | undefined;

/** The current env bag, or `{}` when there's no `process` (browser/Vite). */
function env(): Record<string, string | undefined> {
  return typeof process !== "undefined" && process?.env ? process.env : {};
}

const ENV_INTERP_RE = /\$\$|\$\{([^}]+)\}/g;

/**
 * `${VAR}` / `${VAR:-default}` interpolation in config strings; `$$` → literal `$`.
 * In RN only EXPO_PUBLIC_* vars are present; unknown names (and everything, in the
 * browser, where there's no `process`) expand to "".
 */
export function expandEnv(value: string): string {
  const e = env();
  return value.replace(ENV_INTERP_RE, (match, expr?: string) => {
    if (match === "$$") return "$";
    const idx = expr!.indexOf(":-");
    if (idx >= 0) {
      const key = expr!.slice(0, idx);
      const def = expr!.slice(idx + 2);
      const v = e[key];
      return v !== undefined && v !== "" ? v : def;
    }
    return e[expr!] ?? "";
  });
}

/**
 * Parse the app's tap config from a JSON literal. With no `raw`, reads
 * `EXPO_PUBLIC_REACT_UI_TAP_CONFIG` (Metro/Expo) then `REACT_UI_TAP_CONFIG` (Node/Electron-main).
 * Returns `{}` when nothing is set — including the browser, where `process` is absent.
 * `action` can't survive JSON, so it's never returned here — pass it in code.
 */
export function tapConfig(raw?: string): Partial<TapSetupConfig> {
  // Direct member access (not just a default param) so Metro inlines it reliably.
  const value = raw ?? env().EXPO_PUBLIC_REACT_UI_TAP_CONFIG ?? env().REACT_UI_TAP_CONFIG;
  if (!value) return {};
  return JSON.parse(expandEnv(value)) as Partial<TapSetupConfig>;
}
