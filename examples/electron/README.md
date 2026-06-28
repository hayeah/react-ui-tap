# react-native-tap — electron example

The same `react-native-tap` runtime running inside an **Electron** app, scaffolded with
[electron-vite](https://github.com/alex8088/electron-vite). React and the tap runtime live
entirely in the **renderer** (a Chromium + Vite context), so it behaves exactly like the
browser example: it consumes the library from source via a Vite alias
(`react-native-tap` → `../../src/index.ts`), reads config from `VITE_RNTAP_CONFIG`, and —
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
# rntap from the repo (or `bun add -g @hayeah/rntap`)
alias rntap="bun run $(git rev-parse --show-toplevel)/server/cli.ts"

rntap list                              # → session `electron` connected
rntap -s electron doc                   # reads store.__DOC__
rntap -s electron get  store.count
rntap -s electron call store.increment  # watch the window increment
rntap -s electron set  store.query alice
rntap -s electron call store.login '{"name":"alice"}'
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
