// Wire the tap once, at renderer startup. Imported for its side effects from main.tsx.
//
// The Electron renderer is a Chromium + Vite context, so this is identical to the
// browser example: dev guard is `import.meta.env.DEV`, config comes from
// `VITE_REACT_UI_TAP_CONFIG`, and `action: runInAction` is passed in code. The renderer
// enforces CORS, so the relay's CORS headers are what make this reach the relay.

import { runInAction } from "mobx";
import { tap, tapConfig } from "react-ui-tap";
import { rootStore } from "./RootStore";

if (import.meta.env.DEV) {
  tap.setup(
    { store: rootStore },
    {
      relayURL: "http://localhost:9876",
      session: "electron",
      ...tapConfig(import.meta.env.VITE_REACT_UI_TAP_CONFIG),
      action: runInAction,
      meta: { project: "example-electron" },
    },
  );
}
