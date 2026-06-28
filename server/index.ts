#!/usr/bin/env bun
// Relay HTTP server. Pairs agent commands with app long-polls, keyed by session.
//
//   POST /poll      — app long-polls; first body carries { _register: { session, meta } },
//                     later bodies carry the previous response; returns the next request
//   POST /request   — agent sends get/set/call; blocks until the app responds.
//                     Loud on ambiguity: 503 none / 409 multiple / 404 no-such session
//   GET  /sessions  — list connected sessions + metadata (react-ui-tap list)
//   GET  /health    — summary
//
//   bun run server/index.ts --port 9876 [--debug]

import { RelayServer, TAP_SESSION_HEADER } from "./RelayServer";

const POLL_TIMEOUT_MS = 25_000; // return an idle tick before proxies kill the socket

// Browser & Electron-renderer apps (Chromium) enforce CORS, and the custom
// `x-tap-session` header forces a preflight; RN's fetch ignores all of this. A
// permissive policy is fine for a localhost-only dev tool — `*` also covers the
// Electron production `file://` origin (sent as `Origin: null`).
const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": `Content-Type, ${TAP_SESSION_HEADER}`,
  "Access-Control-Max-Age": "86400",
};

/** `Response.json` with CORS headers attached. */
function json(body: unknown, init?: ResponseInit): Response {
  const res = Response.json(body, init);
  for (const [k, v] of Object.entries(CORS_HEADERS)) res.headers.set(k, v);
  return res;
}

const argv = Bun.argv;
const portIdx = argv.indexOf("--port");
const port = portIdx >= 0 ? Number(argv[portIdx + 1]) : 9876;
const debug = argv.includes("--debug");

function log(...msg: unknown[]) {
  if (debug) console.log("[tap-relay]", ...msg);
}

const relay = new RelayServer();

Bun.serve({
  port,
  async fetch(req) {
    const url = new URL(req.url);
    const session = req.headers.get(TAP_SESSION_HEADER) ?? url.searchParams.get("session");

    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS }); // CORS preflight
    }

    if (url.pathname === "/poll" && req.method === "POST") {
      const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;

      const register = body?._register as { session?: string; meta?: unknown } | undefined;
      if (register) {
        relay.registerSession(session ?? register.session, register.meta);
        log("⊕ register", session ?? register.session, JSON.stringify(register.meta ?? {}));
      } else {
        relay.submitResponse(session, body);
        if (body?._reqID) log("← app response", body._reqID, JSON.stringify(body));
      }

      // Race the next request against an idle timeout so the socket never hangs forever.
      const next = await Promise.race([
        relay.waitForNextRequest(session),
        sleep(POLL_TIMEOUT_MS).then(() => null),
      ]);
      if (!next) return json({}); // idle tick — app just re-polls
      log("→ deliver to app", next._reqID, "session=", session ?? "(default)");
      return json(next);
    }

    if (url.pathname === "/request" && req.method === "POST") {
      const request = (await req.json()) as Record<string, unknown>;
      const dispatched = relay.dispatchRequest(request, session);
      if ("error" in dispatched) {
        log("✗ route error", dispatched.status, dispatched.error);
        return json({ error: dispatched.error }, { status: dispatched.status });
      }
      log("← agent request", request._reqID, JSON.stringify(request));
      const result = await dispatched.promise;
      const { _reqID, ...clean } = result; // strip internal id
      log("→ agent response", _reqID, JSON.stringify(clean));
      return json(clean);
    }

    if (url.pathname === "/sessions") {
      return json(relay.list());
    }

    if (url.pathname === "/health") {
      return json(relay.health());
    }

    return new Response("not found", { status: 404, headers: CORS_HEADERS });
  },
});

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

console.log(`[tap-relay] listening on http://localhost:${port}`);
