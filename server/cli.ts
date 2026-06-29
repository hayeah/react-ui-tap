#!/usr/bin/env bun
// react-ui-tap — CLI for react-ui-tap.
//
//   react-ui-tap server [--port 9876] [--debug]
//   react-ui-tap list                              # connected sessions + metadata
//   react-ui-tap [-s <session>] get <path>
//   react-ui-tap [-s <session>] set <path> <value>
//   react-ui-tap [-s <session>] call <method> [json-params]
//   react-ui-tap [-s <session>] doc                # get store.__DOC__
//   react-ui-tap health
//
// Target a session with -s/--session (exact or unique substring), or the `session`
// field of REACT_UI_TAP_CONFIG. With one app connected, -s is optional. With two+, an
// unspecified command errors with the candidate list — run `react-ui-tap list` to see them.
//
// Env: REACT_UI_TAP_CONFIG — JSON literal or a .json/.toml path, holding { relayURL, session }.

import { TAP_SESSION_HEADER } from "./RelayServer";
import { load } from "./config";

const config = load("REACT_UI_TAP_CONFIG") as { relayURL?: string; session?: string };
const BASE_URL = (config.relayURL || "http://localhost:9876").replace(/\/$/, "");

const rawArgs = process.argv.slice(2);
const session =
  readOption(rawArgs, "--session") ??
  readOption(rawArgs, "-s") ??
  config.session?.trim() ??
  undefined;
const args = stripOption(stripOption(rawArgs, "--session"), "-s");
const [cmd, ...rest] = args;

switch (cmd) {
  case "server":
    await runServer(rest);
    break;
  case "list":
    await list();
    break;
  case "get":
    await get(rest[0] ?? ".");
    break;
  case "doc":
    await get("store.__DOC__");
    break;
  case "set":
    await set(rest[0], rest[1]);
    break;
  case "call":
    await call(rest[0], rest.slice(1).join(" "));
    break;
  case "health":
    await health();
    break;
  default:
    usage();
}

// --- commands ---

async function runServer(serverArgs: string[]) {
  const proc = Bun.spawn(["bun", "run", `${import.meta.dir}/index.ts`, ...serverArgs], {
    stdio: ["inherit", "inherit", "inherit"],
  });
  process.exit(await proc.exited);
}

async function list() {
  const res = await fetch(`${BASE_URL}/sessions`).catch(() => null);
  if (!res) fail(`relay not reachable at ${BASE_URL}`);
  const sessions = (await res.json()) as Array<{
    session: string;
    meta: Record<string, unknown>;
    connected: boolean;
    pending: number;
    lastSeenAt: number | null;
  }>;
  if (!sessions.length) {
    console.log("(no sessions connected)");
    return;
  }
  const now = Date.now();
  const rows = sessions.map((s) => ({
    session: s.session,
    conn: s.connected ? "●" : "○",
    pending: String(s.pending),
    last: s.lastSeenAt ? `${Math.round((now - s.lastSeenAt) / 1000)}s` : "—",
    meta: Object.entries(s.meta)
      .map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : v}`)
      .join(" "),
  }));
  printTable(rows, ["session", "conn", "pending", "last", "meta"]);
}

async function get(path: string) {
  print(await request({ type: "get", path }));
}

async function set(path: string | undefined, raw: string | undefined) {
  if (!path || raw === undefined) fail("Usage: react-ui-tap set <path> <value>");
  const result = await request({ type: "set", path, value: parseValue(raw) });
  if (result.error) fail(result.error);
  console.log(`OK set ${path} = ${JSON.stringify(parseValue(raw))}`);
}

async function call(method: string | undefined, json: string) {
  if (!method) fail("Usage: react-ui-tap call <method> [json-params]");
  // Bare word → string (like `set`), so `call agent.navigate Settings` works; valid
  // JSON is parsed (object → fn(params), array → fn(...params), scalar → fn(params)).
  const params = json.trim() ? parseValue(json) : undefined;
  print(await request({ type: "call", method, params }));
}

async function health() {
  const res = await fetch(`${BASE_URL}/health`).catch(() => null);
  if (!res) fail(`relay not reachable at ${BASE_URL}`);
  console.log(JSON.stringify(await res.json(), null, 2));
}

// --- helpers ---

async function request(body: unknown): Promise<{ data?: unknown; error?: string }> {
  const res = await fetch(`${BASE_URL}/request`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(session ? { [TAP_SESSION_HEADER]: session } : {}),
    },
    body: JSON.stringify(body),
  }).catch((err) => {
    fail(`relay not reachable at ${BASE_URL}: ${err}`);
  });
  return (await res!.json()) as { data?: unknown; error?: string };
}

function print(result: { data?: unknown; error?: string }) {
  if (result.error) fail(result.error);
  console.log(result.data === null ? "null" : JSON.stringify(result.data, null, 2));
}

function printTable(rows: Record<string, string>[], cols: string[]) {
  const widths = cols.map((c) => Math.max(c.length, ...rows.map((r) => (r[c] ?? "").length)));
  const line = (cells: string[]) =>
    cells.map((cell, i) => cell.padEnd(widths[i])).join("  ").trimEnd();
  console.log(line(cols.map((c) => c.toUpperCase())));
  for (const row of rows) console.log(line(cols.map((c) => row[c] ?? "")));
}

function parseValue(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw; // bare word → string
  }
}

function readOption(argv: string[], flag: string): string | undefined {
  const i = argv.indexOf(flag);
  if (i < 0) return undefined;
  const value = argv[i + 1];
  if (!value || value.startsWith("-")) fail(`missing value for ${flag}`);
  return value.trim() || undefined;
}

function stripOption(argv: string[], flag: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === flag) {
      i += 1;
      continue;
    }
    out.push(argv[i]);
  }
  return out;
}

function fail(msg: string): never {
  console.error(`Error: ${msg}`);
  process.exit(1);
}

function usage() {
  console.log(`react-ui-tap — CLI for react-ui-tap

Usage:
  react-ui-tap server [--port 9876] [--debug]
  react-ui-tap list                              # connected sessions + metadata
  react-ui-tap [-s <session>] get  <path>
  react-ui-tap [-s <session>] set  <path> <value>
  react-ui-tap [-s <session>] call <method> [json-params]
  react-ui-tap [-s <session>] doc                # get store.__DOC__
  react-ui-tap health

Examples:
  react-ui-tap list
  react-ui-tap -s projA-ios doc
  react-ui-tap get store.user.name               # -s optional when one app is connected
  react-ui-tap set store.query alice
  react-ui-tap call store.login '{"name":"alice"}'
  react-ui-tap call counter.setCount 5

Env:
  REACT_UI_TAP_CONFIG   JSON literal or .json/.toml path → { relayURL, session }`);
}
