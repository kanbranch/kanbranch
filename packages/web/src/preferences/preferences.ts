import type { Preference } from "@kanbranch/api-client";

/** Whose a preference is: the viewer's account, or one of their workspaces or boards. */
export type PreferenceOwner =
  | { readonly kind: "account" }
  | { readonly kind: "workspace"; readonly workspaceId: string }
  | { readonly kind: "board"; readonly boardId: string };

export const ACCOUNT: PreferenceOwner = { kind: "account" };

/** A preference the viewer's account keeps, and where this browser kept it before. */
export interface AccountPreference {
  readonly owner: PreferenceOwner;
  /** Lowercase letters, digits and dashes, as the API takes them. */
  readonly name: string;
  /** The `localStorage` key of this browser's copy from before, read while the account has none. */
  readonly browserKey?: string;
}

/** Whether `preference` is `wanted`. */
export function isPreference(preference: Preference, { owner, name }: AccountPreference): boolean {
  if (preference.name !== name) {
    return false;
  }
  switch (owner.kind) {
    case "account":
      return preference.workspaceId === null && preference.boardId === null;
    case "workspace":
      return preference.workspaceId === owner.workspaceId && preference.boardId === null;
    case "board":
      return preference.boardId === owner.boardId;
  }
}

/** The value of `wanted` among `preferences`, or undefined when the account has none. */
export function preferenceValue(
  preferences: readonly Preference[],
  wanted: AccountPreference,
): string | undefined {
  return preferences.find((preference) => isPreference(preference, wanted))?.value;
}

/** `preferences` with `saved` in place of the one it replaces, or added. */
export function withPreference(
  preferences: readonly Preference[],
  saved: Preference,
): Preference[] {
  const replaced = (preference: Preference) =>
    preference.name === saved.name &&
    preference.workspaceId === saved.workspaceId &&
    preference.boardId === saved.boardId;
  return [...preferences.filter((preference) => !replaced(preference)), saved];
}

/** The mutation key of a preference's saves, which run one at a time. */
export function preferenceKey({ owner, name }: AccountPreference): string[] {
  switch (owner.kind) {
    case "account":
      return ["preferences", "account", name];
    case "workspace":
      return ["preferences", "workspaces", owner.workspaceId, name];
    case "board":
      return ["preferences", "boards", owner.boardId, name];
  }
}
