import { storeSetting, useStoredSetting } from "@/settings/stored-setting";

/**
 * A value kept in `localStorage` under `key`, so this browser remembers it, the same in every
 * component and tab that shows it. `read` turns what is stored, or null when nothing is, back
 * into a value; `write` turns a value into what to store.
 */
export function useStoredValue<Value>(
  key: string,
  read: (stored: string | null) => Value,
  write: (value: Value) => string,
): [Value, (value: Value) => void] {
  return [read(useStoredSetting(key)), (value) => storeSetting(key, write(value))];
}
