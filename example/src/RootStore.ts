import { makeAutoObservable } from "mobx";

// The MobX root store — the primary thing an agent taps into.
//
// Plain observable properties are readable with `get` and writable with `set`.
// Actions (methods) are invoked with `call`. The `__DOC__` getter is read by the
// agent from source so it knows the whole surface without guessing.

export class User {
  name = "";
  loggedIn = false;

  constructor() {
    makeAutoObservable(this);
  }
}

export class RootStore {
  query = "";
  count = 0;
  user = new User();

  constructor() {
    makeAutoObservable(this);
  }

  get __DOC__() {
    return `
# RootStore

## tap registry

- store — MobX root store
  - store.query (string) — search box text; set to filter
  - store.count (number)
  - store.user.name (string)
  - store.user.loggedIn (boolean)
- navigate(params) — { screen, params? } push a route
- route() — current route name

## actions (call)

- store.increment()
- store.login({ name }) → { name }
- store.reset()

## examples

    rntap get  store.query
    rntap set  store.query alice
    rntap call store.login '{"name":"alice"}'
    rntap call store.increment
`;
  }

  increment() {
    this.count += 1;
  }

  login(params: { name: string }) {
    this.user.name = params.name;
    this.user.loggedIn = true;
    return { name: params.name };
  }

  reset() {
    this.query = "";
    this.count = 0;
    this.user = new User();
  }
}

export const rootStore = new RootStore();
