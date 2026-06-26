# Example

Illustrative source (not a runnable app) showing the convention end to end.

- `RootStore.ts` — MobX root store with a `__DOC__` getter and actions
- `tap.setup.ts` — register stores + start polling, behind `__DEV__`
- `navigation.ts` — module-level nav ref so `navigate` works outside React
- `CounterScreen.tsx` — screen-local handles via `useTap` (refs, `useState`)

Drive it from a terminal:

```bash
# terminal 1 — relay
bunx --bun @hayeah/rntap server --port 9876   # or: cd ../server && bun run index.ts

# terminal 2 — agent
rntap doc
rntap get  store.count
rntap call store.increment
rntap set  store.query alice
rntap call counter.setDraft hello
rntap call counter.focus
```
