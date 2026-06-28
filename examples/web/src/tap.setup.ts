// Wire the tap once, at app startup. Imported for its side effects from main.tsx.
//
// In a browser/Vite app the dev guard is `import.meta.env.DEV` (the Metro `__DEV__`
// global doesn't exist here). Config comes from `VITE_REACT_UI_TAP_CONFIG`; `tapConfig`
// parses that JSON literal. `action: runInAction` is always passed in code — it
// can't survive JSON. Explicit fields below are defaults that the env JSON overrides.

import { runInAction } from "mobx";
import { tap, tapConfig } from "react-ui-tap";
import { rootStore } from "./RootStore";

if (import.meta.env.DEV) {
  tap.setup(
    { store: rootStore },
    {
      relayURL: "http://localhost:9876",
      session: "web",
      ...tapConfig(import.meta.env.VITE_REACT_UI_TAP_CONFIG),
      action: runInAction,
      meta: { project: "example-web" },
    },
  );
}
