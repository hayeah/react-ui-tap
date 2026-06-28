// RelayServer — pairs agent `/request` calls with app `/poll` long-polls, keyed by
// named session so one relay can host several apps/devices without cross-talk.
//
// Routing is deliberately *loud*: with two apps connected and no target specified,
// a command errors with the candidate list instead of silently hitting the first
// one. That silent first-pick was the footgun that sent commands to the wrong app.
//
// This class is transport-agnostic and side-effect free, so it can be unit tested
// without opening a socket. See index.ts for the Bun HTTP wiring.

export const TAP_SESSION_HEADER = "x-tap-session";

const SESSION_STALE_MS = 30_000;

interface PendingRequest {
  _reqID: string;
  request: Record<string, unknown>;
  resolve: (body: Record<string, unknown>) => void;
  delivered: boolean;
}

interface Session {
  key: string;
  meta: Record<string, unknown>;
  queue: PendingRequest[];
  waiting: ((request: Record<string, unknown>) => void) | null;
  lastSeenAt: number | null;
}

/** Resolution of a target: a routable session key, or an error to return verbatim. */
export type Target = { key: string } | { error: string; status: number };

export class RelayServer {
  private readonly sessions = new Map<string, Session>();
  private requestCounter = 0;

  /** App advertised its identity on the first poll. Store meta, mark it seen. */
  registerSession(key: string | null | undefined, meta: unknown): void {
    const session = this.getOrCreate(key, true);
    if (meta && typeof meta === "object") {
      session.meta = { ...session.meta, ...(meta as Record<string, unknown>) };
    }
  }

  /** App handed back a response (the body of its next `/poll`). Resolve the waiter. */
  submitResponse(key: string | null | undefined, body: Record<string, unknown> | null): void {
    const reqID = body?._reqID;
    if (!reqID || typeof reqID !== "string") return;

    const preferred = this.sessions.get(this.normalizeKey(key));
    const owner =
      preferred && preferred.queue.some((p) => p._reqID === reqID)
        ? preferred
        : [...this.sessions.values()].find((s) => s.queue.some((p) => p._reqID === reqID));
    if (!owner) return;

    const idx = owner.queue.findIndex((p) => p._reqID === reqID);
    if (idx < 0) return;
    owner.queue.splice(idx, 1)[0].resolve(body);
  }

  /** App is ready for work. Resolve immediately if queued, else hold the long-poll. */
  waitForNextRequest(key: string | null | undefined): Promise<Record<string, unknown>> {
    const session = this.getOrCreate(key, true);
    const next = session.queue.find((p) => !p.delivered);
    if (next) {
      next.delivered = true;
      return Promise.resolve(next.request);
    }
    return new Promise((resolve) => {
      session.waiting = (request) => {
        session.waiting = null;
        resolve(request);
      };
    });
  }

  /** Agent submitted a command. Returns a promise for the response, or an error Target. */
  dispatchRequest(
    request: Record<string, unknown>,
    target: string | null | undefined,
  ): { promise: Promise<Record<string, unknown>> } | { error: string; status: number } {
    const resolved = this.resolveTarget(target);
    if ("error" in resolved) return resolved;

    request._reqID = `req_${++this.requestCounter}`;
    return { promise: this.deliver(resolved.key, request) };
  }

  /** Listing for `react-ui-tap list` / `GET /sessions`. */
  list() {
    return [...this.sessions.values()].map((s) => ({
      session: s.key,
      meta: s.meta,
      connected: this.isConnected(s),
      pending: s.queue.length,
      waiting: s.waiting !== null,
      lastSeenAt: s.lastSeenAt,
    }));
  }

  health() {
    const sessions = this.list();
    return {
      status: "ok",
      appConnected: sessions.some((s) => s.connected),
      pending: sessions.reduce((sum, s) => sum + s.pending, 0),
      sessions,
    };
  }

  // --- routing ---

  /**
   * Resolve a target to a session key, loudly:
   *   no target → 0 connected: 503 · 1 connected: it · 2+ connected: 409 + list
   *   explicit  → exact / unique-substring match · ambiguous: 409 · none: 404
   */
  private resolveTarget(target: string | null | undefined): Target {
    const trimmed = this.trim(target);

    if (trimmed) {
      if (this.sessions.has(trimmed)) return { key: trimmed };
      const matches = [...this.sessions.keys()].filter((k) => k.includes(trimmed));
      if (matches.length === 1) return { key: matches[0] };
      if (matches.length > 1) {
        return { error: `ambiguous session "${trimmed}": ${matches.join(", ")}`, status: 409 };
      }
      return { error: `no such session: ${trimmed}. ${this.connectedHint()}`, status: 404 };
    }

    const connected = [...this.sessions.values()].filter((s) => this.isConnected(s));
    if (connected.length === 0) return { error: "no app connected", status: 503 };
    if (connected.length === 1) return { key: connected[0].key };
    return {
      error: `multiple apps connected: ${connected.map((s) => s.key).join(", ")} — pass -s <session>`,
      status: 409,
    };
  }

  private connectedHint(): string {
    const live = [...this.sessions.values()].filter((s) => this.isConnected(s)).map((s) => s.key);
    return live.length ? `connected: ${live.join(", ")}` : "no sessions connected";
  }

  private deliver(key: string, request: Record<string, unknown>): Promise<Record<string, unknown>> {
    const session = this.getOrCreate(key, false);
    return new Promise((resolve) => {
      const entry: PendingRequest = {
        _reqID: request._reqID as string,
        request,
        resolve,
        delivered: false,
      };
      session.queue.push(entry);
      if (session.waiting) {
        const deliver = session.waiting;
        session.waiting = null;
        entry.delivered = true;
        deliver(request);
      }
    });
  }

  private getOrCreate(key: string | null | undefined, markSeen: boolean): Session {
    const normalized = this.normalizeKey(key);
    let session = this.sessions.get(normalized);
    if (!session) {
      session = {
        key: normalized,
        meta: {},
        queue: [],
        waiting: null,
        lastSeenAt: markSeen ? Date.now() : null,
      };
      this.sessions.set(normalized, session);
    } else if (markSeen) {
      session.lastSeenAt = Date.now();
    }
    return session;
  }

  private normalizeKey(key: string | null | undefined): string {
    return this.trim(key) ?? "default";
  }

  private trim(value: string | null | undefined): string | null {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
  }

  private isConnected(session: Session): boolean {
    // Trust last-poll recency, not a parked `waiting` resolver — a dead app's
    // long-poll lingers on the relay, so `waiting` would mark it connected forever.
    if (session.lastSeenAt == null) return false;
    return Date.now() - session.lastSeenAt < SESSION_STALE_MS;
  }
}
