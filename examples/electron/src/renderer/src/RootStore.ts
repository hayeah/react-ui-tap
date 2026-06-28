import { makeAutoObservable } from "mobx";

// The MobX root store — the primary thing an agent taps into. Identical in shape
// to the web example; only the session name differs (see tap.setup.ts).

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
# RootStore (electron example)

## tap registry

- store — MobX root store
  - store.query (string) — search box text; set to filter
  - store.count (number)
  - store.user.name (string)
  - store.user.loggedIn (boolean)

## actions (call)

- store.increment()
- store.login({ name }) → { name }
- store.reset()

## examples

    react-ui-tap -s electron get  store.count
    react-ui-tap -s electron set  store.query alice
    react-ui-tap -s electron call store.login '{"name":"alice"}'
    react-ui-tap -s electron call store.increment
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
