---
name: react-ui-tap
description: Make a React app (React Native, Electron, or browser) + MobX agent-drivable — read state, set props, and call actions over an HTTP relay. Use when building apps an AI agent should inspect and control programmatically.
---

# react-ui-tap

Make any React app agent-drivable — **React Native, Electron, or the browser**. An AI agent reads state, sets properties, and calls actions — all over HTTP with `curl` or the `react-ui-tap` CLI.

Register your MobX stores with one `tap.setup()` call. There's no server inside the app: it makes outbound fetches to a relay on your dev machine, which sidesteps device sandboxing and works on simulators, emulators, physical devices, Electron windows, and browser tabs.

The runtime is platform-agnostic — its only hard dependency is `react` (for `useTap`); everything else is `fetch`. React Native is the headline target, but the same library embeds in an [electron-vite](https://github.com/alex8088/electron-vite) renderer or a plain Vite browser app (see [Embedding in Electron / Browser](#embedding-in-electron--browser) and the runnable [`examples/`](examples)).

This is the React Native sibling of [SwiftUITap](https://github.com/hayeah/SwiftUITap) — same relay design, same `get` / `set` / `call` protocol. JavaScript is dynamic, so no macro or codegen is needed: paths resolve against your stores by reflection.

## Core Idea

The agent already knows your code. Instead of guessing at on-screen coordinates, give it direct access to the state tree:

- **`tap` registry** — one object per app. Register stores, callbacks, and refs by name.
- **`__DOC__`** — a getter on your root store. The agent reads it from source to learn the whole surface. Keep it at the top of the store, like a module docstring.
- **`$` prefix** — component refs / element handles: `$searchInput`, `$list`.
- **Everything else** — stores, state, actions. No categories, just names.
- **Stateless paths** — `store.collection(id).items()` beats `select(id)` then `items()`. Every command is self-contained.
- **Register once** — wire the root at app startup; register screen-local handles per mount with `useTap`.

## Architecture

```
┌──────────┐  POST /poll     ┌────────────┐  POST /request   ┌───────────────────┐
│   App    │ ──────────────→ │   Relay    │ ←─────────────── │  Agent            │
│ (client) │ ←── request ─── │  (Bun/TS)  │ ── response ───→ │ react-ui-tap/curl │
└──────────┘ ─── response ─→ │            │                   │                   │
                              └────────────┘                   └───────────────────┘
```

A single `POST /poll` does double duty: its body carries the response to the *previous* request, and its return value is the *next* request to run. The agent's `POST /request` blocks until the app answers. The relay pairs them by an internal `_reqID`. Each app registers a named **session**, so one relay can host several apps at once — and an ambiguous command errors with the candidate list instead of guessing (see [Multiple apps](#multiple-apps--sessions)).

## Quick Start

Install the library in your app and the relay/CLI globally:

```bash
# in your RN app
bun add react-ui-tap        # peer deps: react, react-native, mobx

# the relay + react-ui-tap CLI (Bun)
bun add -g @hayeah/react-ui-tap         # or run from this repo: cd server && bun link
```

Give your root store a `__DOC__` and actions:

```ts
// RootStore.ts
import { makeAutoObservable } from "mobx";

export class RootStore {
  query = "";
  count = 0;

  constructor() { makeAutoObservable(this); }

  get __DOC__() {
    return `
# RootStore
- store.query (string) — set to filter
- store.count (number)
## actions (call)
- store.increment()
- store.login({ name }) → { name }
`;
  }

  increment() { this.count += 1; }
  login(params: { name: string }) { /* ... */ return { name: params.name }; }
}

export const rootStore = new RootStore();
```

Wire it once, behind `__DEV__`:

```ts
// tap.setup.ts — import for side effects from your entry file
import { runInAction } from "mobx";
import { tap } from "react-ui-tap";
import { rootStore } from "./RootStore";

if (__DEV__) {
  // relayURL + session come from EXPO_PUBLIC_REACT_UI_TAP_CONFIG (see Config); pass action in code.
  tap.setup({ store: rootStore }, { action: runInAction });
}
```

One env var holds the config (see [Config](#config)). Export it once and hand it to both the app and the CLI, then start the relay and drive it:

```bash
export REACT_UI_TAP_CONFIG='{"relayURL":"http://localhost:9876","session":"myapp-ios"}'

EXPO_PUBLIC_REACT_UI_TAP_CONFIG="$REACT_UI_TAP_CONFIG" expo start --ios   # the app

react-ui-tap server --port 9876     # terminal 1
react-ui-tap list                   # terminal 2 — see connected sessions
react-ui-tap -s myapp-ios doc       # reads store.__DOC__  (-s optional if only one app)
react-ui-tap get  store.count
react-ui-tap call store.increment
react-ui-tap set  store.query alice
```

## Setup

`tap.setup(entries, cfg)` folds register + configure + connect into one call and returns a teardown:

```ts
const teardown = tap.setup(
  { store, navigate, route },
  {
    relayURL: "http://localhost:9876",  // Android emulator: http://10.0.2.2:9876
    session:  "myapp-ios",              // stable key; falls back if omitted
    meta:     { project: "myapp", commit },  // free-form; shows in `react-ui-tap list`
    action:   runInAction,              // wrap writes (MobX strict mode)
  },
);
```

It's **self-superseding**: a second `setup()` tears the previous one down first, so it's safe across Fast Refresh and StrictMode double-mounts. Call it at module scope (behind `__DEV__`) and ignore the return, or bind it to a component lifecycle — the teardown is exactly a `useEffect` cleanup:

```ts
useEffect(() => tap.setup({ store }, cfg), []);
```

`relayURL`, `session`, `meta`, and `retryMs` default from `EXPO_PUBLIC_REACT_UI_TAP_CONFIG` (see [Config](#config)); anything you pass in `cfg` overrides. `action` is always passed in code — it can't live in JSON.

For dynamic, per-feature registration there are lower-level primitives: `tap.register({ ... })` (merges) and `tap.unregister("name")`. The most important entry is your MobX store; reads, writes, and action calls all resolve against it by dot-path.

### Screen-local handles with `useTap`

Expose refs, `useState`, or screen actions for as long as a screen is mounted. The handle is backed by a ref, so the registry always sees the latest closures without re-registering each render — which is what makes plain hooks tappable.

```tsx
function CounterScreen() {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<TextInput>(null);

  useTap("counter", () => ({
    draft,                                   // react-ui-tap get  counter.draft
    setDraft,                                // react-ui-tap call counter.setDraft hello
    focus: () => inputRef.current?.focus(),  // react-ui-tap call counter.focus
  }));
  // ...
}
```

## Protocol: get / set / call

Three commands resolve a dot-path against the registry. Array indices are numeric segments (`todos.0.title`).

```bash
# get — read state (a path, or "." for the whole registry)
curl localhost:9876/request -d '{"type":"get","path":"store.user.name"}'
# → {"data":"alice"}

# set — write a property (value is JSON; wrapped in the configured action)
curl localhost:9876/request -d '{"type":"set","path":"store.query","value":"alice"}'
# → {"data":null}

# call — invoke an action; the promise is awaited
curl localhost:9876/request -d '{"type":"call","method":"store.login","params":{"name":"alice"}}'
# → {"data":{"name":"alice"}}
```

`call` argument convention:

| `params` | invocation | use for |
|---|---|---|
| omitted | `fn()` | no-arg actions |
| object | `fn(params)` | command-style actions: `login({ name })` |
| array | `fn(...params)` | positional args: `setCount(5)` → `params: [5]` |

Errors come back as `{ "error": "..." }` — `not a function: foo`, `no such path: bar`, or the thrown message.

## CLI: `react-ui-tap`

```bash
react-ui-tap server [--port 9876] [--debug]
react-ui-tap list                              # connected sessions + metadata
react-ui-tap [-s <session>] get  <path>
react-ui-tap [-s <session>] set  <path> <value>
react-ui-tap [-s <session>] call <method> [json-params]
react-ui-tap [-s <session>] doc                # get store.__DOC__
react-ui-tap health
```

```bash
react-ui-tap list
react-ui-tap -s myapp-ios doc                  # exact or unique substring (-s ios works)
react-ui-tap get  store.user.name              # -s optional when one app is connected
react-ui-tap set  store.query alice            # bare word → string; valid JSON parsed
react-ui-tap call store.login '{"name":"alice"}'
react-ui-tap call counter.setCount 5           # array/scalar JSON → positional
```

Env: `REACT_UI_TAP_CONFIG` (see [Config](#config)) supplies `relayURL` and the default `session`.

## Shimming Other State Patterns

The registry resolves paths against plain objects, so anything that exposes "a readable state object" plus "a way to write" fits. MobX is the zero-ceremony case; others get a thin adapter.

### MobX (primary)

Register the observable store directly. Reads traverse observables, writes go through `runInAction`, actions are `call`ed. Nothing else to do.

### Redux

```ts
import { reduxAdapter } from "react-ui-tap";

tap.register({ redux: reduxAdapter(store, {
  increment: () => ({ type: "counter/increment" }),
}) });
```

```bash
react-ui-tap get  redux.state.counter.value
react-ui-tap call redux.dispatch '{"type":"counter/increment"}'
react-ui-tap call redux.increment          # surfaced action creator
```

### Zustand

```ts
import { zustandAdapter } from "react-ui-tap";
tap.register({ bears: zustandAdapter(useBearStore) });
```

```bash
react-ui-tap get  bears.state.count
react-ui-tap call bears.setState '{"count":5}'
```

### React hooks (`useState`)

Hand `useTap` a factory closing over the current value and setter (see `useTap` above). The agent reads `counter.draft` and drives `counter.setDraft`.

## Config

One env var per side, both holding the same JSON shape (`{ relayURL, session, meta, retryMs }`) — so you export it once and feed both:

```bash
export REACT_UI_TAP_CONFIG='{"relayURL":"http://localhost:9876","session":"myapp-ios"}'
EXPO_PUBLIC_REACT_UI_TAP_CONFIG="$REACT_UI_TAP_CONFIG" expo start --ios
```

- **`REACT_UI_TAP_CONFIG`** — read by the `react-ui-tap` CLI. A JSON literal, or a path to a `.json`/`.toml` file.
- **`EXPO_PUBLIC_REACT_UI_TAP_CONFIG`** — read by the app. JSON literal only (no `fs` in RN). The `EXPO_PUBLIC_` prefix is what makes Expo inline the value into the bundle.

String values interpolate `${VAR}` / `${VAR:-default}` (`$$` → literal `$`), so `{"relayURL":"http://${TAP_HOST:-localhost}:9876"}` resolves at load. `tap.setup`'s `cfg` overrides any config field; `action` is passed in code. This follows the [hayeah-ts/config](https://github.com/hayeah/dotfiles/tree/master/libs) single-env-var convention.

## Embedding in Electron / Browser

The same runtime drives an Electron renderer or a plain browser React app. In Electron, React runs in the **renderer** (a Chromium + Vite context), so Electron and the browser are the same case. Two things differ from React Native:

- **Dev guard.** There's no Metro `__DEV__` global. Use Vite's `import.meta.env.DEV`:

  ```ts
  import { tap, tapConfig } from "react-ui-tap";
  import { runInAction } from "mobx";

  if (import.meta.env.DEV) {
    tap.setup(
      { store },
      {
        relayURL: "http://localhost:9876",
        session: "web",                              // or "electron"
        ...tapConfig(import.meta.env.VITE_REACT_UI_TAP_CONFIG), // single-env-var, browser side
        action: runInAction,
      },
    );
  }
  ```

  Config comes from `VITE_REACT_UI_TAP_CONFIG` — the browser analog of `EXPO_PUBLIC_REACT_UI_TAP_CONFIG` (Vite inlines `VITE_*`). `tapConfig()` is browser-safe: with no `process` global it returns `{}` instead of throwing, so passing the value in explicitly (as above) is the reliable path. You can also skip the env var entirely and hand `relayURL`/`session` straight to `tap.setup`.

- **CORS.** Chromium enforces CORS and the custom `x-tap-session` header triggers a preflight (React Native's `fetch` ignores both). The bundled relay sends permissive CORS headers and answers `OPTIONS`, so this works out of the box — no flags, no `webSecurity: false`.

Consume the library however your bundler prefers — Vite/esbuild transpile the shipped TS source directly. The two runnable examples alias `react-ui-tap` to `../../src/index.ts` to prove this end to end:

- [`examples/web`](examples/web) — Vite + React + MobX in the browser
- [`examples/electron`](examples/electron) — [electron-vite](https://github.com/alex8088/electron-vite) + React + MobX

Each README shows how to start the relay, boot the app, and drive it with `react-ui-tap`.

## Multiple apps / sessions

Each `tap.setup()` registers a named **session**, so one relay hosts several apps/devices (an iOS sim *and* an Android emulator, or two projects) without cross-talk. `react-ui-tap list` is the source of truth:

```
$ react-ui-tap list
SESSION        CONN  PENDING  META                          LAST
projA-ios      ●     0        project=projectA commit=abc1  1s
projB-android  ●     0        project=projectB commit=def4  0s
```

Routing is **loud**, never a guess:

- one app connected → no `-s` needed
- two+ connected, no `-s` → error with the candidate list (`multiple apps connected: …`)
- `-s <session>` → exact or unique-substring match; ambiguous/unknown → error

Name the session at launch (via `REACT_UI_TAP_CONFIG`'s `session`) so the agent already knows what to target — it declares identity rather than discovering it. Put anything useful in `meta` (commit, branch, project, agent id) and it shows in `list`. For hard isolation across projects, run one relay per project on its own port (`relayURL`); sessions then only multiplex the co-located devices of one project.

## Networking Notes

- **iOS simulator** — shares the host network: `http://localhost:9876`.
- **Android emulator** — reach the host at `http://10.0.2.2:9876`.
- **Physical device** — point at your machine's LAN IP: `http://192.168.x.y:9876` (same Wi-Fi).
- **Cleartext HTTP** — debug builds allow localhost by default; for a LAN IP on Android you may need `usesCleartextTraffic` / a network-security config in the debug manifest, and iOS an ATS exception. Keep all of this behind `__DEV__`.
- **Electron / browser** — `http://localhost:9876` over CORS; the relay handles it (see [Embedding in Electron / Browser](#embedding-in-electron--browser)).

## Production

Guard `setup` so release builds carry no agent surface — `__DEV__` on React Native, `import.meta.env.DEV` on Vite (Electron/browser):

```ts
if (__DEV__) tap.setup({ store }, { action: runInAction });               // React Native
if (import.meta.env.DEV) tap.setup({ store }, { action: runInAction });   // Electron / browser
```

The `tap` import itself is inert until you call `setup`. Metro dead-strips the `if (__DEV__)` block from release bundles; Vite/Rollup drops the `import.meta.env.DEV` branch in production builds.

## Complementary Tools

The tap channel drives state, not pixels. For the visual layer, pair it with the platform tools the agent already has:

- **Screenshots** — `xcrun simctl io booted screenshot out.png` (iOS sim), `adb exec-out screencap -p > out.png` (Android), `screencapture` / CDP for an Electron window or browser tab.
- **Coordinate taps** — expose a ref and read its frame via `call $input.measureInWindow`-style handles, then `adb shell input tap x y` / a simulator tap. Prefer `call`ing an action over synthesizing a touch when you can.

## Relay Server

```bash
react-ui-tap server --port 9876 --debug
curl localhost:9876/health
# → {"status":"ok","appConnected":true,"pending":0,"sessions":[...]}
curl localhost:9876/sessions   # what react-ui-tap list renders
```

The relay is transport-agnostic and session-routed (`x-tap-session` header). One relay can serve an iOS sim, an Android emulator, an Electron window, and a browser tab at once; it refuses ambiguous targeting rather than guessing (see [Multiple apps](#multiple-apps--sessions)). It sends permissive CORS headers (`*`) and answers `OPTIONS` preflights so Chromium-based clients (browser, Electron renderer) can reach it. `RelayServer.ts` is pure and unit-tested (`bun test`).

## Repo Layout

```
react-ui-tap/
├── src/                     # the library (bundlers consume TS source directly)
│   ├── index.ts             #   tap singleton, useTap, tapConfig, adapters
│   ├── Tap.ts               #   tap.setup(entries, cfg) → teardown (self-superseding)
│   ├── TapRegistry.ts       #   get/set/call dispatch over a dot-path
│   ├── Poller.ts            #   long-poll loop (session/meta, abortable)
│   ├── useTap.ts            #   screen-local handle hook
│   ├── config.ts            #   EXPO_PUBLIC_/VITE_/REACT_UI_TAP_CONFIG (browser-safe, JSON literal)
│   └── adapters.ts          #   redux / zustand shims
├── server/                  # relay + react-ui-tap CLI (Bun) — CORS-enabled for browser/Electron
│   ├── RelayServer.ts       #   request/poll pairing, session routing (pure)
│   ├── index.ts             #   Bun HTTP entry (/poll, /request, /sessions, /health)
│   ├── cli.ts               #   react-ui-tap
│   ├── config.ts            #   REACT_UI_TAP_CONFIG (file path or JSON literal)
│   └── RelayServer.test.ts
├── example/                 # React Native: illustrative store + screen + setup
└── examples/
    ├── web/                 # browser: Vite + React + MobX
    └── electron/            # desktop: electron-vite + React + MobX
```
