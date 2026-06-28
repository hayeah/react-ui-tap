import { useRef, useState } from "react";
import { Button, Text, TextInput, View, type TextInput as RNTextInput } from "react-native";
import { observer } from "mobx-react-lite";
import { useTap } from "react-ui-tap";
import { rootStore } from "./RootStore";

// Two things a screen exposes:
//   - global store state lives on `store` (registered once in tap.setup)
//   - screen-local handles (a ref, a useState setter, a screen action) go under
//     a namespace via `useTap`, live only while this screen is mounted.

export const CounterScreen = observer(function CounterScreen() {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<RNTextInput>(null);

  useTap("counter", () => ({
    draft, // read with: react-ui-tap get counter.draft
    setDraft, // drive with: react-ui-tap call counter.setDraft hello
    focus: () => inputRef.current?.focus(),
    submit: () => {
      rootStore.query = draft;
      setDraft("");
    },
  }));

  return (
    <View>
      <Text>count: {rootStore.count}</Text>
      <Text>query: {rootStore.query}</Text>
      <TextInput ref={inputRef} value={draft} onChangeText={setDraft} placeholder="search" />
      <Button title="increment" onPress={() => rootStore.increment()} />
    </View>
  );
});
