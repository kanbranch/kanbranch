import { type Preference, unwrap } from "@kanbranch/api-client";
import {
  type QueryClient,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { api, errorMessage } from "@/api/client";
import { preferencesQuery } from "@/api/queries";
import {
  type AccountPreference,
  type PreferenceOwner,
  preferenceKey,
  preferenceValue,
  withPreference,
} from "./preferences";

/**
 * A value the viewer's account keeps, so it follows them between devices. `read` turns what is
 * kept, or null when nothing is, back into a value; `write` turns a value into what to keep.
 *
 * A change shows at once and is saved in the background, one request at a time, leaving out
 * values a later change replaced. When saving fails, a toast says so and the account's value
 * shows again.
 */
export function usePreference<Value>(
  preference: AccountPreference,
  read: (stored: string | null) => Value,
  write: (value: Value) => string,
): [Value, (value: Value) => void] {
  const queryClient = useQueryClient();
  const preferences = useQuery(preferencesQuery());
  const mutationKey = preferenceKey(preference);
  const id = mutationKey.join("/");
  // TanStack Query tells components about a save after the browser may have painted, so the
  // latest change also shows through state until its save settles.
  const [changed, setChanged] = useState<{ id: string; value: string }>();
  const unsaved = useMutationState({
    filters: { mutationKey, status: "pending" },
    select: ({ state }) => state.variables,
  }).filter((value) => typeof value === "string");
  const { mutate } = useMutation({
    mutationKey,
    scope: { id },
    mutationFn: async (value: string) =>
      latestUnsaved(queryClient, mutationKey) === value
        ? savePreference(preference.owner, preference.name, value)
        : undefined,
    onSuccess: (saved) => {
      if (saved !== undefined) {
        keepSaved(queryClient, saved);
      }
    },
    onError: (error) => {
      toast.error("Could not save this change to your account.", {
        description: errorMessage(error),
      });
    },
    onSettled: () => setChanged((current) => (current?.id === id ? undefined : current)),
  });

  const stored =
    (changed?.id === id ? changed.value : undefined) ??
    unsaved.at(-1) ??
    preferenceValue(preferences.data?.items ?? [], preference) ??
    browserCopy(preference);
  return [
    read(stored),
    (value) => {
      const written = write(value);
      setChanged({ id, value: written });
      mutate(written);
    },
  ];
}

/**
 * Whether the viewer's preferences have loaded, or failed to, so that what they arrange can wait
 * for them instead of moving once they come.
 */
export function usePreferencesLoaded(): boolean {
  return !useQuery(preferencesQuery()).isPending;
}

/**
 * The value of `preference` now, for code outside React: its latest change still saving, else what
 * the account keeps, else what this browser kept before, or null.
 */
export function preferenceNow(
  queryClient: QueryClient,
  preference: AccountPreference,
): string | null {
  const unsaved = latestUnsaved(queryClient, preferenceKey(preference));
  if (typeof unsaved === "string") {
    return unsaved;
  }
  const items = queryClient.getQueryData(preferencesQuery().queryKey)?.items ?? [];
  return preferenceValue(items, preference) ?? browserCopy(preference);
}

/**
 * Saves `value` as `preference` for code outside React, such as undo, and shows it once saved.
 *
 * @throws ApiError if the API refuses it.
 */
export async function changePreference(
  queryClient: QueryClient,
  preference: AccountPreference,
  value: string,
): Promise<void> {
  keepSaved(queryClient, await savePreference(preference.owner, preference.name, value));
}

/** The value of the latest save of a preference still to finish, if any. */
function latestUnsaved(queryClient: QueryClient, mutationKey: readonly string[]): unknown {
  const pending = queryClient.getMutationCache().findAll({ mutationKey, status: "pending" });
  return pending.at(-1)?.state.variables;
}

function keepSaved(queryClient: QueryClient, saved: Preference): void {
  const { queryKey } = preferencesQuery();
  if (queryClient.getQueryData(queryKey) === undefined) {
    void queryClient.invalidateQueries({ queryKey });
    return;
  }
  queryClient.setQueryData(
    queryKey,
    (data) => data && { items: withPreference(data.items, saved) },
  );
}

function browserCopy({ browserKey }: AccountPreference): string | null {
  return browserKey === undefined ? null : localStorage.getItem(browserKey);
}

function savePreference(owner: PreferenceOwner, name: string, value: string): Promise<Preference> {
  const body = { value };
  switch (owner.kind) {
    case "account":
      return unwrap(api.PUT("/api/v1/preferences/{name}", { params: { path: { name } }, body }));
    case "workspace":
      return unwrap(
        api.PUT("/api/v1/workspaces/{workspaceId}/preferences/{name}", {
          params: { path: { workspaceId: owner.workspaceId, name } },
          body,
        }),
      );
    case "board":
      return unwrap(
        api.PUT("/api/v1/boards/{boardId}/preferences/{name}", {
          params: { path: { boardId: owner.boardId, name } },
          body,
        }),
      );
  }
}
