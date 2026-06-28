// Single-env-var config for the CLI/agent side. Vendored from hayeah-ts/config.
//
// One env var per app (`<APP>_CONFIG`) — here `REACT_UI_TAP_CONFIG`. The value is either a
// file path (`.json` / `.toml`, detected by extension) or a JSON literal. Same JSON
// shape the app reads from `EXPO_PUBLIC_REACT_UI_TAP_CONFIG`.

import { readFileSync, existsSync } from "fs";

const ENV_INTERP_RE = /\$\$|\$\{([^}]+)\}/g;

/** `${VAR}` / `${VAR:-default}` interpolation; `$$` → literal `$`. */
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

/** Load config from `envVar` (file path or JSON literal). `{}` when unset/missing. */
export function load(envVar: string): Record<string, unknown> {
  const value = process.env[envVar];
  if (!value) return {};

  if (value.endsWith(".toml")) {
    if (!existsSync(value)) return {};
    return parseSimpleTOML(readFileSync(value, "utf-8"));
  }
  if (value.endsWith(".json")) {
    if (!existsSync(value)) return {};
    return JSON.parse(readFileSync(value, "utf-8"));
  }
  return JSON.parse(value); // JSON literal
}

// Minimal flat TOML (key = value; strings, numbers, booleans).
function parseSimpleTOML(content: string): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    result[trimmed.slice(0, eq).trim()] = parseTOMLValue(trimmed.slice(eq + 1).trim());
  }
  return result;
}

function parseTOMLValue(raw: string): unknown {
  if (raw === "true") return true;
  if (raw === "false") return false;
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    return raw.slice(1, -1);
  }
  if (/^-?\d+\.\d+$/.test(raw)) return parseFloat(raw);
  if (/^-?\d+$/.test(raw)) return parseInt(raw, 10);
  return raw;
}
