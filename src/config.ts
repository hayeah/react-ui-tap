// Single-env-var config for the app side. Vendored from hayeah-ts/config, trimmed
// to be React-Native-safe: a JSON literal only — no `fs`, no file paths.
//
// The app reads `EXPO_PUBLIC_RNTAP_CONFIG`. The `EXPO_PUBLIC_` prefix is what makes
// Expo inline the value into the JS bundle. It holds the same JSON shape the `rntap`
// CLI reads from `RNTAP_CONFIG`, so one exported value drives both sides:
//
//   export RNTAP_CONFIG='{"relayURL":"http://localhost:9876","session":"myapp-ios"}'
//   EXPO_PUBLIC_RNTAP_CONFIG="$RNTAP_CONFIG" expo start --ios

import type { TapSetupConfig } from "./Tap";

// RN provides a `process.env` object holding inlined EXPO_PUBLIC_* values.
declare const process: { env: Record<string, string | undefined> };

const ENV_INTERP_RE = /\$\$|\$\{([^}]+)\}/g;

/**
 * `${VAR}` / `${VAR:-default}` interpolation in config strings; `$$` → literal `$`.
 * In RN only EXPO_PUBLIC_* vars are present; unknown names expand to "".
 */
export function expandEnv(value: string): string {
  return value.replace(ENV_INTERP_RE, (match, expr?: string) => {
    if (match === "$$") return "$";
    const idx = expr!.indexOf(":-");
    if (idx >= 0) {
      const key = expr!.slice(0, idx);
      const def = expr!.slice(idx + 2);
      const v = process.env[key];
      return v !== undefined && v !== "" ? v : def;
    }
    return process.env[expr!] ?? "";
  });
}

/**
 * Parse the app's tap config from a JSON literal (default: `EXPO_PUBLIC_RNTAP_CONFIG`).
 * `action` can't survive JSON, so it's never returned here — pass it in code.
 */
export function tapConfig(raw?: string): Partial<TapSetupConfig> {
  // Direct member access (not just a default param) so Metro inlines it reliably.
  const value = raw ?? process.env.EXPO_PUBLIC_RNTAP_CONFIG;
  if (!value) return {};
  return JSON.parse(expandEnv(value)) as Partial<TapSetupConfig>;
}
