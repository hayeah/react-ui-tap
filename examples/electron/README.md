# react-ui-tap — electron example

The same `react-ui-tap` runtime running inside an **Electron** app, scaffolded with
[electron-vite](https://github.com/alex8088/electron-vite). React and the tap runtime live
entirely in the **renderer** (a Chromium + Vite context), so it behaves exactly like the
browser example: it consumes the library from source via a Vite alias
(`react-ui-tap` → `../../src/index.ts`), reads config from `VITE_REACT_UI_TAP_CONFIG`, and —
because the renderer is Chromium — relies on the relay's **CORS** headers.

## Run

```bash
# 1. relay (from the repo root)
bun run server/index.ts --port 9876

# 2. the electron app
cd examples/electron
bun install          # downloads the Electron binary (trustedDependencies)
bun run dev          # launches the desktop window
```

## Drive it

```bash
# react-ui-tap from the repo (or `bun add -g @hayeah/react-ui-tap`)
alias react-ui-tap="bun run $(git rev-parse --show-toplevel)/server/cli.ts"

react-ui-tap list                              # → session `electron` connected
react-ui-tap -s electron doc                   # reads store.__DOC__
react-ui-tap -s electron get  store.count
react-ui-tap -s electron call store.increment  # watch the window increment
react-ui-tap -s electron set  store.query alice
react-ui-tap -s electron call store.login '{"name":"alice"}'
```

`-s electron` is optional when this is the only app connected.

## Layout

```
examples/electron/
├── electron.vite.config.ts   # main / preload / renderer; renderer aliases the lib to source
└── src/
    ├── main/index.ts         # BrowserWindow; loads the renderer (no tap code here)
    ├── preload/index.ts      # empty — renderer talks to the relay directly
    └── renderer/
        ├── index.html
        └── src/{main,App,RootStore,tap.setup}.tsx|ts
```
