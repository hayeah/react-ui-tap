---
name: react-native-tap
description: Make a React Native + MobX app agent-drivable — read state, set props, and call actions over an HTTP relay. Use when building RN apps an AI agent should inspect and control programmatically.
---

# react-native-tap

Make any React Native app agent-drivable. An AI agent reads state, sets properties, and calls actions — all over HTTP with `curl` or the `rntap` CLI.

Register your MobX stores on the `tap` singleton and start a long-poll loop. There's no server inside the app: it makes outbound fetches to a relay on your dev machine, which sidesteps device sandboxing and works on simulators, emulators, and physical devices.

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
┌──────────┐  POST /poll     ┌────────────┐  POST /request   ┌───────────┐
│  RN App  │ ──────────────→ │   Relay    │ ←─────────────── │  Agent    │
│ (client) │ ←── request ─── │  (Bun/TS)  │ ── response ───→ │ rntap/curl│
└──────────┘ ─── response ─→ │            │                   │           │
                              └────────────┘                   └───────────┘
```

A single `POST /poll` does double duty: its body carries the response to the *previous* request, and its return value is the *next* request to run. The agent's `POST /request` blocks until the app answers. The relay pairs them by an internal `_reqID`. A device header lets one relay fan out to several apps at once.

## Quick Start

Install the library in your app and the relay/CLI globally:

```bash
# in your RN app
bun add react-native-tap        # peer deps: react, react-native, mobx

# the relay + rntap CLI (Bun)
bun add -g @hayeah/rntap         # or run from this repo: cd server && bun link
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

Wire the registry once, behind `__DEV__`:

```ts
// tap.setup.ts — import for side effects from your entry file
import { runInAction } from "mobx";
import { tap, startTap } from "react-native-tap";
import { rootStore } from "./RootStore";

if (__DEV__) {
  tap.configure({ action: runInAction });   // MobX strict-mode safe writes
  tap.register({ store: rootStore });
  startTap({ url: "http://localhost:9876" }); // Android emulator: http://10.0.2.2:9876
}
```

Start the relay and drive the app:

```bash
rntap server --port 9876     # terminal 1

rntap doc                    # terminal 2 — reads store.__DOC__
rntap get  store.count
rntap call store.increment
rntap set  store.query alice
```

## The tap Registry

```ts
import { tap } from "react-native-tap";

tap.register({ store, navigate, route });  // add/replace named entries
tap.unregister("store");                    // remove
tap.configure({ action: runInAction });     // wrap writes (MobX strict mode)
```

`register` merges, so you can add entries from anywhere. The most important entry is your MobX store; reads, writes, and action calls all resolve against it by dot-path.

### Screen-local handles with `useTap`

Expose refs, `useState`, or screen actions for as long as a screen is mounted. The handle is backed by a ref, so the registry always sees the latest closures without re-registering each render — which is what makes plain hooks tappable.

```tsx
function CounterScreen() {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<TextInput>(null);

  useTap("counter", () => ({
    draft,                                   // rntap get  counter.draft
    setDraft,                                // rntap call counter.setDraft hello
    focus: () => inputRef.current?.focus(),  // rntap call counter.focus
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

## CLI: `rntap`

```bash
rntap [--device <id>] server [--port 9876] [--debug]
rntap [--device <id>] get  <path>
rntap [--device <id>] set  <path> <value>
rntap [--device <id>] call <method> [json-params]
rntap [--device <id>] doc            # get store.__DOC__
rntap [--device <id>] health
```

```bash
rntap get  store.user.name
rntap set  store.query alice          # bare word → string; valid JSON parsed
rntap call store.login '{"name":"alice"}'
rntap call counter.setCount 5         # array/scalar JSON → positional
```

Env: `RNTAP_URL` (default `http://localhost:9876`), `RNTAP_DEVICE`.

## Shimming Other State Patterns

The registry resolves paths against plain objects, so anything that exposes "a readable state object" plus "a way to write" fits. MobX is the zero-ceremony case; others get a thin adapter.

### MobX (primary)

Register the observable store directly. Reads traverse observables, writes go through `runInAction`, actions are `call`ed. Nothing else to do.

### Redux

```ts
import { reduxAdapter } from "react-native-tap";

tap.register({ redux: reduxAdapter(store, {
  increment: () => ({ type: "counter/increment" }),
}) });
```

```bash
rntap get  redux.state.counter.value
rntap call redux.dispatch '{"type":"counter/increment"}'
rntap call redux.increment          # surfaced action creator
```

### Zustand

```ts
import { zustandAdapter } from "react-native-tap";
tap.register({ bears: zustandAdapter(useBearStore) });
```

```bash
rntap get  bears.state.count
rntap call bears.setState '{"count":5}'
```

### React hooks (`useState`)

Hand `useTap` a factory closing over the current value and setter (see `useTap` above). The agent reads `counter.draft` and drives `counter.setDraft`.

## Networking Notes

- **iOS simulator** — shares the host network: `http://localhost:9876`.
- **Android emulator** — reach the host at `http://10.0.2.2:9876`.
- **Physical device** — point at your machine's LAN IP: `http://192.168.x.y:9876` (same Wi-Fi).
- **Cleartext HTTP** — debug builds allow localhost by default; for a LAN IP on Android you may need `usesCleartextTraffic` / a network-security config in the debug manifest, and iOS an ATS exception. Keep all of this behind `__DEV__`.

## Production

Guard registration and polling with `__DEV__` so release builds carry no agent surface:

```ts
if (__DEV__) { tap.register({ store }); startTap(); }
```

The `tap` import itself is inert until you `register` and `startTap`.

## Complementary Tools

The tap channel drives state, not pixels. For the visual layer, pair it with the platform tools the agent already has:

- **Screenshots** — `xcrun simctl io booted screenshot out.png` (iOS sim), `adb exec-out screencap -p > out.png` (Android).
- **Coordinate taps** — expose a ref and read its frame via `call $input.measureInWindow`-style handles, then `adb shell input tap x y` / a simulator tap. Prefer `call`ing an action over synthesizing a touch when you can.

## Relay Server

```bash
rntap server --port 9876 --debug
curl localhost:9876/health
# → {"status":"ok","appConnected":true,"pending":0,"devices":[...]}
```

The relay is transport-agnostic and device-routed (`x-tap-device` header). One relay can serve an iOS sim and an Android emulator at once; target with `rntap --device <id> ...`. `RelayServer.ts` is pure and unit-tested (`cd server && bun test`).

## Repo Layout

```
react-native-tap/
├── src/                     # the RN library (Metro consumes TS source)
│   ├── index.ts             #   tap singleton, startTap, useTap, adapters
│   ├── TapRegistry.ts       #   get/set/call dispatch over a dot-path
│   ├── Poller.ts            #   long-poll loop
│   ├── useTap.ts            #   screen-local handle hook
│   └── adapters.ts          #   redux / zustand shims
├── server/                  # relay + rntap CLI (Bun)
│   ├── RelayServer.ts       #   request/poll pairing, device routing (pure)
│   ├── index.ts             #   Bun HTTP entry (/poll, /request, /health)
│   ├── cli.ts               #   rntap
│   └── RelayServer.test.ts
└── example/                 # illustrative store + screen + setup
```
