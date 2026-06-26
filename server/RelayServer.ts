// RelayServer — pairs agent `/request` calls with app `/poll` long-polls.
//
// Same design as SwiftUITap's relay: the app is an HTTP *client* that long-polls;
// the agent POSTs a command that blocks until the app answers. Requests carry an
// internal `_reqID` so responses can be matched back. A device header lets one
// relay fan out to several apps (iOS sim + Android emulator + a phone).
//
// This class is transport-agnostic and side-effect free, so it can be unit tested
// without opening a socket. See index.ts for the Bun HTTP wiring.

export const TAP_DEVICE_HEADER = "x-tap-device";

const DEFAULT_DEVICE_KEY = "__default__";
const DEVICE_STALE_MS = 30_000;

interface PendingRequest {
  _reqID: string;
  request: Record<string, unknown>;
  resolve: (body: Record<string, unknown>) => void;
  delivered: boolean;
}

interface DeviceState {
  key: string;
  queue: PendingRequest[];
  waiting: ((request: Record<string, unknown>) => void) | null;
  lastSeenAt: number | null;
}

export class RelayServer {
  private readonly devices = new Map<string, DeviceState>();
  private requestCounter = 0;

  /** App handed back a response (the body of its next `/poll`). Resolve the waiter. */
  submitResponse(device: string | null | undefined, body: Record<string, unknown> | null): void {
    const reqID = body?._reqID;
    if (!reqID || typeof reqID !== "string") return;

    const preferred = this.devices.get(this.normalizeKey(device));
    const owner =
      preferred && preferred.queue.some((p) => p._reqID === reqID)
        ? preferred
        : [...this.devices.values()].find((d) => d.queue.some((p) => p._reqID === reqID));
    if (!owner) return;

    const idx = owner.queue.findIndex((p) => p._reqID === reqID);
    if (idx < 0) return;
    owner.queue.splice(idx, 1)[0].resolve(body);
  }

  /** App is ready for work. Resolve immediately if queued, else hold the long-poll. */
  waitForNextRequest(device: string | null | undefined): Promise<Record<string, unknown>> {
    const state = this.getOrCreate(device, true);
    const next = state.queue.find((p) => !p.delivered);
    if (next) {
      next.delivered = true;
      return Promise.resolve(next.request);
    }
    return new Promise((resolve) => {
      state.waiting = (request) => {
        state.waiting = null;
        resolve(request);
      };
    });
  }

  /** Agent submitted a command. Returns a promise for the app's response, or null if no app. */
  dispatchRequest(
    request: Record<string, unknown>,
    targetDevice: string | null | undefined,
  ): Promise<Record<string, unknown>> | null {
    const key = this.resolveTargetKey(targetDevice);
    if (!key) return null;

    request._reqID = `req_${++this.requestCounter}`;
    return this.deliver(key, request);
  }

  health() {
    const devices = [...this.devices.values()].map((d) => ({
      device: d.key === DEFAULT_DEVICE_KEY ? null : d.key,
      connected: this.isConnected(d),
      pending: d.queue.length,
      waiting: d.waiting !== null,
      lastSeenAt: d.lastSeenAt,
    }));
    return {
      status: "ok",
      appConnected: devices.some((d) => d.connected),
      pending: devices.reduce((sum, d) => sum + d.pending, 0),
      devices,
    };
  }

  private deliver(key: string, request: Record<string, unknown>): Promise<Record<string, unknown>> {
    const state = this.getOrCreate(key, false);
    return new Promise((resolve) => {
      const entry: PendingRequest = {
        _reqID: request._reqID as string,
        request,
        resolve,
        delivered: false,
      };
      state.queue.push(entry);
      if (state.waiting) {
        const deliver = state.waiting;
        state.waiting = null;
        entry.delivered = true;
        deliver(request);
      }
    });
  }

  private resolveTargetKey(device: string | null | undefined): string | null {
    const trimmed = this.trim(device);
    if (trimmed) return this.normalizeKey(trimmed);
    for (const d of this.devices.values()) {
      if (this.isConnected(d)) return d.key;
    }
    return null;
  }

  private getOrCreate(device: string | null | undefined, markSeen: boolean): DeviceState {
    const key = this.normalizeKey(device);
    let state = this.devices.get(key);
    if (!state) {
      state = { key, queue: [], waiting: null, lastSeenAt: markSeen ? Date.now() : null };
      this.devices.set(key, state);
    } else if (markSeen) {
      state.lastSeenAt = Date.now();
    }
    return state;
  }

  private normalizeKey(device: string | null | undefined): string {
    return this.trim(device) ?? DEFAULT_DEVICE_KEY;
  }

  private trim(value: string | null | undefined): string | null {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
  }

  private isConnected(device: DeviceState): boolean {
    if (device.waiting) return true;
    if (device.lastSeenAt == null) return false;
    return Date.now() - device.lastSeenAt < DEVICE_STALE_MS;
  }
}
