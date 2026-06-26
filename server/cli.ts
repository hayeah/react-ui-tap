#!/usr/bin/env bun
// rntap — CLI for react-native-tap.
//
//   rntap [--device <id>] server [--port 9876] [--debug]
//   rntap [--device <id>] get <path>
//   rntap [--device <id>] set <path> <value>
//   rntap [--device <id>] call <method> [json-params]
//   rntap [--device <id>] doc                 # shorthand for: get store.__DOC__
//   rntap [--device <id>] health
//
// Env: RNTAP_URL (default http://localhost:9876), RNTAP_DEVICE

import { TAP_DEVICE_HEADER } from "./RelayServer";

const BASE_URL = (process.env.RNTAP_URL || "http://localhost:9876").replace(/\/$/, "");

const rawArgs = process.argv.slice(2);
const device = readOption(rawArgs, "--device") ?? process.env.RNTAP_DEVICE?.trim() ?? undefined;
const args = stripOption(rawArgs, "--device");
const [cmd, ...rest] = args;

switch (cmd) {
  case "server":
    await runServer(rest);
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

async function get(path: string) {
  const result = await request({ type: "get", path });
  print(result);
}

async function set(path: string | undefined, raw: string | undefined) {
  if (!path || raw === undefined) fail("Usage: rntap set <path> <value>");
  const result = await request({ type: "set", path, value: parseValue(raw) });
  if (result.error) fail(result.error);
  console.log(`OK set ${path} = ${JSON.stringify(parseValue(raw))}`);
}

async function call(method: string | undefined, json: string) {
  if (!method) fail("Usage: rntap call <method> [json-params]");
  const params = json.trim() ? parseJSON(json) : undefined;
  const result = await request({ type: "call", method, params });
  print(result);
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
      ...(device ? { [TAP_DEVICE_HEADER]: device } : {}),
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

function parseValue(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw; // bare word → string
  }
}

function parseJSON(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    fail(`invalid JSON: ${raw}`);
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
  console.log(`rntap — CLI for react-native-tap

Usage:
  rntap [--device <id>] server [--port 9876] [--debug]
  rntap [--device <id>] get <path>
  rntap [--device <id>] set <path> <value>
  rntap [--device <id>] call <method> [json-params]
  rntap [--device <id>] doc          # get store.__DOC__
  rntap [--device <id>] health

Examples:
  rntap server --port 9876
  rntap doc
  rntap get store.user.name
  rntap set store.query alice
  rntap call store.login '{"email":"a@b.com","password":"x"}'
  rntap call counter.setCount 5

Env:
  RNTAP_URL     default http://localhost:9876
  RNTAP_DEVICE  optional target device id`);
}
