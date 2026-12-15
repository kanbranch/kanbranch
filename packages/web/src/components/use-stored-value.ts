import { useState } from "react";

/**
 * A value kept in `localStorage` under `key`, so this browser remembers it. `read` turns what is
 * stored, or null when nothing is, back into a value; `write` turns a value into what to store.
 */
export function useStoredValue<Value>(
  key: string,
  read: (stored: string | null) => Value,
  write: (value: Value) => string,
): [Value, (value: Value) => void] {
  const [value, setValue] = useState(() => read(localStorage.getItem(key)));

  function store(next: Value): void {
    localStorage.setItem(key, write(next));
    setValue(next);
  }

  return [value, store];
}
