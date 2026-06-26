// Poller — the app's long-poll loop against the relay.
//
// A single `POST /poll` does double duty: its body carries the response to the
// *previous* request, and its return value is the *next* request to run. The very
// first poll instead carries a `_register` envelope ({ session, meta }) so the relay
// can list this app; the same envelope is re-sent after a reconnect so a restarted
// relay relearns the session.
//
// No server runs inside the app — it only makes outbound fetches, which sidesteps
// device sandboxing and works on simulators, emulators, and physical devices.

import type { TapRegistry, TapRequest } from "./TapRegistry";

/** Header carrying the session key on every poll, so the relay can route. */
export const TAP_SESSION_HEADER = "x-tap-session";

export interface TapPollOptions {
  /** Relay base URL. iOS sim: localhost. Android emulator: 10.0.2.2. */
  relayURL?: string;
  /** Stable session key — names this app/device on the relay. */
  session: string;
  /** Free-form metadata advertised to the relay (bundle id, commit, etc.). */
  meta?: Record<string, unknown>;
  /** Reconnect backoff after a network error (ms). Default 2000. */
  retryMs?: number;
  /** Log poll errors. Default true. */
  log?: boolean;
}

/** Drives a registry from the relay. `stop()` aborts the in-flight long-poll. */
export class Poller {
  private running = false;
  private controller: AbortController | null = null;

  constructor(
    private readonly registry: TapRegistry,
    private readonly options: TapPollOptions,
  ) {}

  start(): () => void {
    if (this.running) return () => this.stop();
    this.running = true;
    this.controller = new AbortController();
    void this.loop();
    return () => this.stop();
  }

  stop(): void {
    this.running = false;
    this.controller?.abort(); // cancel the parked long-poll so teardown is instant
    this.controller = null;
  }

  private async loop(): Promise<void> {
    const url = (this.options.relayURL ?? "http://localhost:9876").replace(/\/$/, "");
    const retryMs = this.options.retryMs ?? 2000;
    const log = this.options.log ?? true;
    const signal = this.controller?.signal;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      [TAP_SESSION_HEADER]: this.options.session,
    };

    const register = { _register: { session: this.options.session, meta: this.options.meta ?? {} } };
    let needsRegister = true; // first poll (and the first after any reconnect) advertises identity
    let pending: unknown = null; // response to the previous request, piggybacked

    while (this.running) {
      try {
        const body = needsRegister ? register : (pending ?? {});
        needsRegister = false;

        const res = await fetch(`${url}/poll`, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal,
        });
        const request = (await res.json()) as TapRequest & { _reqID?: string };

        if (request && request._reqID) {
          const result = await this.registry.dispatch(request);
          pending = { ...result, _reqID: request._reqID };
        } else {
          pending = null; // idle tick (relay long-poll timed out) — just re-poll
        }
      } catch (err) {
        if (!this.running) return; // aborted by stop() — not an error
        if (log) console.warn(`[tap] poll error, retrying in ${retryMs}ms:`, err);
        pending = null;
        needsRegister = true; // re-advertise after a reconnect
        await sleep(retryMs);
      }
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
