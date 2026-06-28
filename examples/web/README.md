# react-native-tap — web example

The same `react-native-tap` runtime running in a plain **browser** React app (Vite +
MobX). It consumes the library straight from source via a Vite alias
(`react-native-tap` → `../../src/index.ts`), so there's no build step to prove
embedding.

Unlike React Native, the browser enforces **CORS**, so the relay must send CORS
headers — it does (see `server/index.ts`). Config comes from `VITE_RNTAP_CONFIG`
(a JSON literal), the browser-side analog of Expo's `EXPO_PUBLIC_RNTAP_CONFIG`.

## Run

```bash
# 1. relay (from the repo root)
bun run server/index.ts --port 9876

# 2. the web app
cd examples/web
bun install
bun run dev          # → http://localhost:5173
```

Open the page in a browser so the app executes and starts long-polling the relay.

## Drive it

```bash
# rntap from the repo (or `bun add -g @hayeah/rntap`)
alias rntap="bun run $(git rev-parse --show-toplevel)/server/cli.ts"

rntap list                         # → session `web` connected
rntap -s web doc                   # reads store.__DOC__
rntap -s web get  store.count
rntap -s web call store.increment  # watch the page increment
rntap -s web set  store.query alice
rntap -s web call store.login '{"name":"alice"}'
```

`-s web` is optional when this is the only app connected.
