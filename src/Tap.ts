// Tap — the app-facing facade. Extends the pure dispatch registry with a single
// `setup()` that folds configure + register + connect into one self-superseding,
// abortable call. Keeping this separate from TapRegistry leaves the dispatch core
// free of any Poller dependency (and unit-testable on its own).

import { TapRegistry } from "./TapRegistry";
import { Poller } from "./Poller";
import { tapConfig } from "./config";

export interface TapSetupConfig {
  /** Relay base URL. iOS sim: localhost. Android emulator: 10.0.2.2. Default localhost:9876. */
  relayURL?: string;
  /** Stable session key. Stamp it at launch (e.g. from an env var) so the agent knows it. */
  session?: string;
  /** Free-form metadata advertised to the relay for `react-ui-tap list`. */
  meta?: Record<string, unknown>;
  /** Wrap state writes — MobX strict mode: `{ action: runInAction }`. */
  action?: (fn: () => void) => void;
  /** Reconnect backoff after a network error (ms). Default 2000. */
  retryMs?: number;
}

export class Tap extends TapRegistry {
  private rootTeardown: (() => void) | null = null;
  private fallback: string | null = null;

  /**
   * Wire the registry and start polling in one call. Returns a teardown.
   *
   * Self-superseding: a second `setup()` (Fast Refresh re-running the module, or a
   * StrictMode double-mount) tears down the previous one first — no leaked poller.
   * Use the return value directly as a `useEffect` cleanup:
   *
   *   useEffect(() => tap.setup({ store }, cfg), [])
   *
   * or call it once at module scope behind `__DEV__` and ignore the return.
   */
  setup(entries: Record<string, unknown>, config: TapSetupConfig = {}): () => void {
    this.rootTeardown?.(); // supersede any prior setup

    // Defaults come from EXPO_PUBLIC_REACT_UI_TAP_CONFIG; explicit `config` wins.
    const env = tapConfig();
    const cfg: TapSetupConfig = {
      ...env,
      ...config,
      meta: { ...(env.meta ?? {}), ...(config.meta ?? {}) },
    };

    if (cfg.action) this.configure({ action: cfg.action });
    this.register(entries);

    const session = cfg.session?.trim() || this.fallbackSession();
    const poller = new Poller(this, {
      relayURL: cfg.relayURL,
      session,
      meta: cfg.meta,
      retryMs: cfg.retryMs,
    });
    const stop = poller.start();

    const teardown = () => {
      stop();
      this.unregister(...Object.keys(entries));
      if (this.rootTeardown === teardown) this.rootTeardown = null;
    };
    this.rootTeardown = teardown;
    return teardown;
  }

  /** Stable-for-this-runtime fallback when no session is named. Survives Fast Refresh. */
  private fallbackSession(): string {
    return (this.fallback ??= `app-${Math.random().toString(36).slice(2, 8)}`);
  }
}
