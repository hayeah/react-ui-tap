// TapRegistry — the in-app dispatch table an agent drives over the relay.
//
// The app registers named entries (MobX stores, callbacks, refs) on a single
// root object. The relay forwards `get` / `set` / `call` commands; the registry
// resolves a dot-path against the root and reads, writes, or invokes.
//
// Core is state-library-agnostic. For MobX strict mode, call
// `tap.configure({ action: runInAction })` once so writes happen inside an action.

/** A command as it arrives from the relay (mirrors the agent's POST body). */
export type TapRequest =
  | { type: "get"; path: string; _reqID?: string }
  | { type: "set"; path: string; value: unknown; _reqID?: string }
  | { type: "call"; method: string; params?: unknown; _reqID?: string };

/** The dispatch result. `data` on success, `error` (a string) on failure. */
export type TapResponse = { data?: unknown; error?: string };

export interface TapConfig {
  /** Wrap state writes (e.g. MobX `runInAction`). Default: run immediately. */
  action: (fn: () => void) => void;
}

export class TapRegistry {
  private root: Record<string, unknown> = {};
  private config: TapConfig = { action: (fn) => fn() };

  /** Tune how writes are applied. MobX: `tap.configure({ action: runInAction })`. */
  configure(config: Partial<TapConfig>): this {
    this.config = { ...this.config, ...config };
    return this;
  }

  /** Register or replace named entries on the tap root. */
  register(entries: Record<string, unknown>): this {
    Object.assign(this.root, entries);
    return this;
  }

  /** Remove named entries (used by `useTap` cleanup). */
  unregister(...names: string[]): this {
    for (const name of names) delete this.root[name];
    return this;
  }

  /** Snapshot of every registered name (functions are omitted by JSON). */
  snapshot(): Record<string, unknown> {
    return this.root;
  }

  /** Resolve a single command. Never throws — errors come back as `{ error }`. */
  async dispatch(req: TapRequest): Promise<TapResponse> {
    try {
      switch (req.type) {
        case "get":
          return { data: this.get(req.path) };
        case "set":
          this.set(req.path, req.value);
          return { data: null };
        case "call":
          return { data: await this.call(req.method, req.params) };
        default:
          return { error: `unknown command: ${(req as { type: string }).type}` };
      }
    } catch (err) {
      return { error: errorMessage(err) };
    }
  }

  /** Read a dot-path. `.` or `""` returns the whole root. */
  get(path: string): unknown {
    if (path === "." || path === "") return this.root;
    return resolve(this.root, path);
  }

  /** Write a dot-path. Wrapped in the configured `action`. */
  set(path: string, value: unknown): void {
    const { parent, key } = resolveParent(this.root, path);
    if (parent == null) throw new Error(`no such path: ${path}`);
    this.config.action(() => {
      (parent as Record<string, unknown>)[key] = value;
    });
  }

  /**
   * Invoke a function at a dot-path.
   *
   * - `params` omitted        → `fn()`
   * - `params` is an array     → `fn(...params)` (positional)
   * - otherwise               → `fn(params)`     (single object arg)
   *
   * Promises are awaited, so async actions / MobX flows return their value.
   */
  async call(method: string, params: unknown): Promise<unknown> {
    const { parent, key } = resolveParent(this.root, method);
    const fn = parent == null ? undefined : (parent as Record<string, unknown>)[key];
    if (typeof fn !== "function") throw new Error(`not a function: ${method}`);

    const result =
      params === undefined
        ? (fn as (...a: unknown[]) => unknown).call(parent)
        : Array.isArray(params)
          ? (fn as (...a: unknown[]) => unknown).apply(parent, params)
          : (fn as (...a: unknown[]) => unknown).call(parent, params);

    return (await result) ?? null;
  }
}

function resolve(root: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((obj, key) => {
    return obj == null ? obj : (obj as Record<string, unknown>)[key];
  }, root);
}

function resolveParent(root: unknown, path: string): { parent: unknown; key: string } {
  const parts = path.split(".");
  const key = parts.pop() as string;
  const parent = parts.reduce<unknown>((obj, k) => {
    return obj == null ? obj : (obj as Record<string, unknown>)[k];
  }, root);
  return { parent, key };
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
