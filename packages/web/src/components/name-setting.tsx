import { type FormEvent, useId, useState } from "react";
import { errorMessage } from "@/api/client";
import { Input } from "@/components/ui/input";
import { MAX_NAME_LENGTH } from "./name-form";
import { SettingRow } from "./setting-row";

/**
 * The name of something, such as a board, in a field that saves on Enter or when it loses focus.
 * Escape, or leaving it blank, puts the saved name back. If `onRename` fails, the reason shows
 * below and the field keeps the name, so it can be fixed.
 */
export function NameSetting({
  name,
  detail,
  onRename,
}: {
  /** The saved name. */
  name: string;
  detail: string;
  /** Left out for viewers who may not rename it, who only see the name. */
  onRename: ((name: string) => Promise<unknown>) | undefined;
}) {
  const id = useId();
  // Undefined until edited, so that the field follows the saved name.
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  if (onRename === undefined) {
    return (
      <SettingRow label="Name" detail={detail}>
        <p className="w-[220px] truncate font-medium">{name}</p>
      </SettingRow>
    );
  }
  const rename = onRename;

  function undo(): void {
    setDraft(undefined);
    setError(undefined);
  }

  async function save(): Promise<void> {
    if (saving) {
      return;
    }
    const next = draft?.trim();
    if (next === undefined || next === "" || next === name) {
      undo();
      return;
    }
    setSaving(true);
    try {
      await rename(next);
      undo();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void save();
  }

  return (
    <SettingRow id={id} label="Name" detail={detail}>
      <form className="flex w-[220px] flex-col gap-1.5" onSubmit={submit}>
        <Input
          id={id}
          maxLength={MAX_NAME_LENGTH}
          value={draft ?? name}
          readOnly={saving}
          aria-invalid={error !== undefined}
          aria-describedby={error === undefined ? undefined : `${id}-error`}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => void save()}
          onKeyDown={(event) => {
            if (event.key === "Escape" && draft !== undefined && draft !== name) {
              // Only the edit is undone; the next Escape closes the window.
              event.preventDefault();
              event.stopPropagation();
              undo();
            }
          }}
        />
        {error !== undefined && (
          <p id={`${id}-error`} role="alert" className="text-destructive text-xs">
            {error}
          </p>
        )}
      </form>
    </SettingRow>
  );
}
