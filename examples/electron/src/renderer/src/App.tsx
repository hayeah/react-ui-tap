import { observer } from "mobx-react-lite";
import { runInAction } from "mobx";
import { rootStore } from "./RootStore";

// A trivial UI whose state is the MobX store the agent drives. Drive it from a
// terminal and watch the Electron window update live:
//
//   react-ui-tap -s electron call store.increment
//   react-ui-tap -s electron set  store.query hello

export const App = observer(function App() {
  const s = rootStore;
  return (
    <main style={styles.main}>
      <h1>react-ui-tap — electron</h1>
      <p style={styles.hint}>
        Drive this window from a terminal with <code>react-ui-tap</code>. State lives in a MobX
        store registered as <code>store</code>.
      </p>

      <section style={styles.card}>
        <div style={styles.row}>
          <strong>count</strong>
          <span data-testid="count">{s.count}</span>
          <button onClick={() => s.increment()}>increment</button>
        </div>

        <div style={styles.row}>
          <strong>query</strong>
          <input
            value={s.query}
            onChange={(e) => runInAction(() => (s.query = e.target.value))}
            placeholder="type or `react-ui-tap set store.query …`"
          />
        </div>

        <div style={styles.row}>
          <strong>user</strong>
          <span data-testid="user">
            {s.user.loggedIn ? `${s.user.name} (logged in)` : "(logged out)"}
          </span>
        </div>

        <button onClick={() => s.reset()}>reset</button>
      </section>
    </main>
  );
});

const styles: Record<string, React.CSSProperties> = {
  main: { fontFamily: "system-ui, sans-serif", maxWidth: 560, margin: "3rem auto", padding: "0 1rem" },
  hint: { color: "#555" },
  card: { display: "grid", gap: 12, padding: 16, border: "1px solid #ddd", borderRadius: 8 },
  row: { display: "flex", gap: 12, alignItems: "center" },
};
