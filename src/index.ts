// react-ui-tap — make a React Native app agent-drivable over a relay.
//
// Register your MobX stores (and any callbacks/refs) and start the long-poll loop
// in one call, then an agent drives the app with get/set/call over `react-ui-tap`.
//
//   import { runInAction } from "mobx";
//   import { tap } from "react-ui-tap";
//
//   // relayURL + session come from EXPO_PUBLIC_REACT_UI_TAP_CONFIG; pass action in code.
//   if (__DEV__) {
//     tap.setup({ store: rootStore, navigate, route }, { action: runInAction });
//   }

import { Tap } from "./Tap";
import { makeUseTap } from "./useTap";

export { TapRegistry } from "./TapRegistry";
export type { TapRequest, TapResponse, TapConfig } from "./TapRegistry";
export { Tap } from "./Tap";
export type { TapSetupConfig } from "./Tap";
export { Poller, TAP_SESSION_HEADER } from "./Poller";
export type { TapPollOptions } from "./Poller";
export { reduxAdapter, zustandAdapter } from "./adapters";
export type { ReduxLike, ZustandLike } from "./adapters";
export { tapConfig, expandEnv } from "./config";

/** The app-wide tap. `tap.setup(entries, cfg)` wires everything; returns a teardown. */
export const tap = new Tap();

/** `useTap(name, factory)` — expose screen-local handles while mounted. */
export const useTap = makeUseTap(tap);
