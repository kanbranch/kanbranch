import { useState } from "react";

/**
 * A value kept in `localStorage` under `key`, so this browser remembers it. `read` turns what is
 * stored, or null when nothing is, back into a value; `write` turns a value into what to store.
 * A new `key`, such as the next workspace's, is read again.
 */
export function useStoredValue<Value>(
  key: string,
  read: (stored: string | null) => Value,
  write: (value: Value) => string,
): [Value, (value: Value) => void] {
  const [stored, setStored] = useState(() => ({ key, value: read(localStorage.getItem(key)) }));
  let { value } = stored;
  if (stored.key !== key) {
    value = read(localStorage.getItem(key));
    setStored({ key, value });
  }

  function store(next: Value): void {
    localStorage.setItem(key, write(next));
    setStored({ key, value: next });
  }

  return [value, store];
}
