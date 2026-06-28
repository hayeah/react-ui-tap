// useTap — expose screen-local handles (refs, hook state, screen actions) under
// a namespace while a screen is mounted, then clean up on unmount.
//
// The registered handle is a Proxy backed by a ref, so the registry always sees
// the *latest* closures and state without re-registering on every render. This is
// what makes plain `useState` shimmable: hand `useTap` a factory that closes over
// the current value and setter.
//
//   function Counter() {
//     const [count, setCount] = useState(0)
//     useTap("counter", () => ({ count, setCount }))
//     ...
//   }
//
//   react-ui-tap get counter.count
//   react-ui-tap call counter.setCount 5

import { useEffect, useRef } from "react";
import type { TapRegistry } from "./TapRegistry";

export function makeUseTap(registry: TapRegistry) {
  return function useTap(name: string, factory: () => Record<string, unknown>): void {
    const ref = useRef(factory);
    ref.current = factory; // refresh closures every render

    useEffect(() => {
      const handle = new Proxy(
        {},
        {
          get: (_t, key) => ref.current()[key as string],
          has: (_t, key) => (key as string) in ref.current(),
          ownKeys: () => Reflect.ownKeys(ref.current()),
          getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
        },
      );
      registry.register({ [name]: handle });
      return () => {
        registry.unregister(name);
      };
    }, [name, registry]);
  };
}
