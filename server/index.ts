#!/usr/bin/env bun
// Relay HTTP server. Pairs agent commands with app long-polls.
//
//   POST /poll     — app long-polls; body carries the previous response,
//                    the return value is the next request to run
//   POST /request  — agent sends get/set/call; blocks until the app responds
//   GET  /health   — connection status
//
//   bun run server/index.ts --port 9876 [--debug]

import { RelayServer, TAP_DEVICE_HEADER } from "./RelayServer";

const POLL_TIMEOUT_MS = 25_000; // return an idle tick before proxies kill the socket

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
    const device = req.headers.get(TAP_DEVICE_HEADER) ?? url.searchParams.get("device");

    if (url.pathname === "/poll" && req.method === "POST") {
      const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      relay.submitResponse(device, body);
      if (body?._reqID) log("← app response", body._reqID, JSON.stringify(body));

      // Race the next request against an idle timeout so the socket never hangs forever.
      const next = await Promise.race([
        relay.waitForNextRequest(device),
        sleep(POLL_TIMEOUT_MS).then(() => null),
      ]);
      if (!next) return Response.json({}); // idle tick — app just re-polls
      log("→ deliver to app", next._reqID, "device=", device ?? "(default)");
      return Response.json(next);
    }

    if (url.pathname === "/request" && req.method === "POST") {
      const request = (await req.json()) as Record<string, unknown>;
      const resultPromise = relay.dispatchRequest(request, device);
      if (!resultPromise) {
        return Response.json({ error: "no app connected" }, { status: 503 });
      }
      log("← agent request", request._reqID, JSON.stringify(request));
      const result = await resultPromise;
      const { _reqID, ...clean } = result; // strip internal id
      log("→ agent response", _reqID, JSON.stringify(clean));
      return Response.json(clean);
    }

    if (url.pathname === "/health") {
      return Response.json(relay.health());
    }

    return new Response("not found", { status: 404 });
  },
});

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

console.log(`[tap-relay] listening on http://localhost:${port}`);
