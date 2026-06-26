// Poller — the app's long-poll loop against the relay.
//
// A single `POST /poll` does double duty: its body carries the response to the
// *previous* request, and its return value is the *next* request to run. The
// first poll sends `{}` (no `_reqID`), so the relay just hands back work.
//
// No server runs inside the app — it only makes outbound fetches, which sidesteps
// device sandboxing and works on simulators, emulators, and physical devices.

import type { TapRegistry, TapRequest } from "./TapRegistry";

/** Header the app stamps so one relay can fan out to several devices. */
export const TAP_DEVICE_HEADER = "x-tap-device";

export interface TapPollOptions {
  /** Relay base URL. iOS sim: localhost. Android emulator: 10.0.2.2. */
  url?: string;
  /** Optional device id; lets one relay route to multiple apps. */
  device?: string;
  /** Reconnect backoff after a network error (ms). Default 2000. */
  retryMs?: number;
  /** Log poll errors. Default true. */
  log?: boolean;
}

/** Drives a registry from the relay. Returns a `stop()` handle. */
export class Poller {
  private running = false;

  constructor(
    private readonly registry: TapRegistry,
    private readonly options: TapPollOptions = {},
  ) {}

  start(): () => void {
    if (this.running) return () => this.stop();
    this.running = true;
    void this.loop();
    return () => this.stop();
  }

  stop(): void {
    this.running = false;
  }

  private async loop(): Promise<void> {
    const url = (this.options.url ?? "http://localhost:9876").replace(/\/$/, "");
    const retryMs = this.options.retryMs ?? 2000;
    const log = this.options.log ?? true;

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.options.device) headers[TAP_DEVICE_HEADER] = this.options.device;

    let pending: unknown = null; // response to the previous request, piggybacked

    while (this.running) {
      try {
        const res = await fetch(`${url}/poll`, {
          method: "POST",
          headers,
          body: JSON.stringify(pending ?? {}),
        });
        const request = (await res.json()) as TapRequest & { _reqID?: string };

        if (request && request._reqID) {
          const result = await this.registry.dispatch(request);
          pending = { ...result, _reqID: request._reqID };
        } else {
          pending = null; // idle tick (relay long-poll timed out) — just re-poll
        }
      } catch (err) {
        if (log) console.warn(`[tap] poll error, retrying in ${retryMs}ms:`, err);
        pending = null;
        await sleep(retryMs);
      }
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
