// Adapters — thin shims so the same get/set/call protocol drives non-MobX state.
//
// The registry resolves dot-paths against plain objects, so any store that can
// present "a readable state object" + "a way to write" fits. These helpers just
// shape that surface.

/** Minimal Redux-ish store surface. */
export interface ReduxLike {
  getState(): unknown;
  dispatch(action: unknown): unknown;
}

/**
 * Expose a Redux store. Read with `get redux.state...`, write by dispatching:
 *
 *   tap.register({ redux: reduxAdapter(store) })
 *
 *   react-ui-tap get  redux.state.user.name
 *   react-ui-tap call redux.dispatch '{"type":"counter/increment"}'
 *
 * Pass `actions` to surface action creators as named methods:
 *
 *   reduxAdapter(store, { increment: () => ({ type: "counter/increment" }) })
 *   react-ui-tap call redux.increment
 */
export function reduxAdapter(
  store: ReduxLike,
  actions: Record<string, (...args: unknown[]) => unknown> = {},
): Record<string, unknown> {
  const wired: Record<string, unknown> = {
    get state() {
      return store.getState();
    },
    dispatch: (action: unknown) => store.dispatch(action),
  };
  for (const [name, creator] of Object.entries(actions)) {
    wired[name] = (...args: unknown[]) => store.dispatch(creator(...args));
  }
  return wired;
}

/** Minimal Zustand-ish store surface. */
export interface ZustandLike {
  getState(): unknown;
  setState(partial: unknown): void;
}

/**
 * Expose a Zustand store:
 *
 *   tap.register({ store: zustandAdapter(useBearStore) })
 *
 *   react-ui-tap get  store.state.bears
 *   react-ui-tap call store.setState '{"bears":5}'
 */
export function zustandAdapter(store: ZustandLike): Record<string, unknown> {
  return {
    get state() {
      return store.getState();
    },
    setState: (partial: unknown) => store.setState(partial),
  };
}
