// Wire the tap registry once, at app startup. Import this for its side effects
// from your entry file (index.js / App.tsx) behind a __DEV__ guard.
//
//   if (__DEV__) require("./tap.setup");

import { runInAction } from "mobx";
import { tap, startTap } from "react-native-tap";
import { rootStore } from "./RootStore";
import { navigationRef } from "./navigation";

if (__DEV__) {
  // MobX strict mode: route writes through an action.
  tap.configure({ action: runInAction });

  tap.register({
    store: rootStore,
    navigate: (params: { screen: string; params?: object }) =>
      navigationRef.navigate(params.screen as never, params.params as never),
    route: () => navigationRef.getCurrentRoute()?.name,
  });

  // Android emulator reaches the host relay at 10.0.2.2; iOS sim uses localhost.
  startTap({ url: process.env.EXPO_PUBLIC_TAP_URL ?? "http://localhost:9876" });
}
