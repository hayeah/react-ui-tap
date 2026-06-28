# Example

Illustrative source (not a runnable app) showing the convention end to end.

- `RootStore.ts` — MobX root store with a `__DOC__` getter and actions
- `tap.setup.ts` — register stores + start polling, behind `__DEV__`
- `navigation.ts` — module-level nav ref so `navigate` works outside React
- `CounterScreen.tsx` — screen-local handles via `useTap` (refs, `useState`)

Drive it from a terminal:

```bash
# terminal 1 — relay
bunx --bun @hayeah/react-ui-tap server --port 9876   # or: cd ../server && bun run index.ts

# terminal 2 — agent
react-ui-tap doc
react-ui-tap get  store.count
react-ui-tap call store.increment
react-ui-tap set  store.query alice
react-ui-tap call counter.setDraft hello
react-ui-tap call counter.focus
```
