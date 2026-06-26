// react-native-tap — make a React Native app agent-drivable over a relay.
//
// Register your MobX stores (and any callbacks/refs) on the `tap` singleton,
// start the long-poll loop, and an agent drives the app with get/set/call.

import { TapRegistry } from "./TapRegistry";
import { Poller, type TapPollOptions } from "./Poller";
import { makeUseTap } from "./useTap";

export { TapRegistry } from "./TapRegistry";
export type { TapRequest, TapResponse, TapConfig } from "./TapRegistry";
export { Poller, TAP_DEVICE_HEADER } from "./Poller";
export type { TapPollOptions } from "./Poller";
export { reduxAdapter, zustandAdapter } from "./adapters";
export type { ReduxLike, ZustandLike } from "./adapters";

/** The app-wide tap registry. Register stores here. */
export const tap = new TapRegistry();

/** `useTap(name, factory)` — expose screen-local handles while mounted. */
export const useTap = makeUseTap(tap);

let activePoller: Poller | null = null;

/**
 * Start polling the relay for the `tap` singleton. Idempotent. Guard with
 * `__DEV__` so release builds carry no agent surface.
 *
 *   if (__DEV__) {
 *     tap.register({ store: rootStore })
 *     startTap({ url: "http://localhost:9876" })
 *   }
 */
export function startTap(options: TapPollOptions = {}): () => void {
  activePoller ??= new Poller(tap, options);
  return activePoller.start();
}

/** Stop the active poller (e.g. on teardown). */
export function stopTap(): void {
  activePoller?.stop();
  activePoller = null;
}
