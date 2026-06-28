// Wire the tap once, at app startup. Import this for its side effects from your
// entry file (index.js / App.tsx) behind a __DEV__ guard.
//
//   if (__DEV__) require("./tap.setup");
//
// `setup` folds configure + register + connect into one self-superseding call, so
// it's safe across Fast Refresh and StrictMode double-mounts. `relayURL` + `session`
// come from EXPO_PUBLIC_REACT_UI_TAP_CONFIG — name the session at launch so the agent knows
// which app it's driving:
//
//   export REACT_UI_TAP_CONFIG='{"relayURL":"http://localhost:9876","session":"myapp-ios"}'
//   EXPO_PUBLIC_REACT_UI_TAP_CONFIG="$REACT_UI_TAP_CONFIG" expo start --ios

import { runInAction } from "mobx";
import { tap } from "react-ui-tap";
import { rootStore } from "./RootStore";
import { navigationRef } from "./navigation";

if (__DEV__) {
  tap.setup(
    {
      store: rootStore,
      navigate: (params: { screen: string; params?: object }) =>
        navigationRef.navigate(params.screen as never, params.params as never),
      route: () => navigationRef.getCurrentRoute()?.name,
    },
    {
      // relayURL + session inherited from EXPO_PUBLIC_REACT_UI_TAP_CONFIG; override here if needed.
      // Android emulator reaches the host relay at 10.0.2.2; iOS sim uses localhost.
      action: runInAction, // MobX strict-mode safe writes
      meta: { project: "example" },
    },
  );
}
