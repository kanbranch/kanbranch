import type { Preference } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import {
  ACCOUNT,
  type AccountPreference,
  isPreference,
  preferenceKey,
  preferenceValue,
  withPreference,
} from "./preferences";

function preference(fields: Partial<Preference>): Preference {
  return {
    name: "order",
    workspaceId: null,
    boardId: null,
    value: "",
    updatedAt: "2026-12-06T10:00:00.000Z",
    ...fields,
  };
}

const OWN = preference({ value: "account" });
const WORKSPACE = preference({ workspaceId: "acme", value: "workspace" });
const BOARD = preference({ workspaceId: "acme", boardId: "plans", value: "board" });

describe("preferences", () => {
  it("tells the account's own from those about its workspaces and boards", () => {
    const own: AccountPreference = { owner: ACCOUNT, name: "order" };
    const workspace: AccountPreference = {
      owner: { kind: "workspace", workspaceId: "acme" },
      name: "order",
    };
    const board: AccountPreference = { owner: { kind: "board", boardId: "plans" }, name: "order" };
    const all = [BOARD, WORKSPACE, OWN];

    expect(preferenceValue(all, own)).toBe("account");
    expect(preferenceValue(all, workspace)).toBe("workspace");
    expect(preferenceValue(all, board)).toBe("board");
    expect(preferenceValue(all, { ...own, name: "pins" })).toBeUndefined();
    expect(isPreference(BOARD, { owner: { kind: "board", boardId: "other" }, name: "order" })).toBe(
      false,
    );
  });

  it("replaces the preference a save changed, and adds a new one", () => {
    const changed = preference({ workspaceId: "acme", value: "changed" });
    expect(withPreference([OWN, WORKSPACE, BOARD], changed)).toEqual([OWN, BOARD, changed]);

    const added = preference({ name: "pins", value: "acme" });
    expect(withPreference([OWN], added)).toEqual([OWN, added]);
  });

  it("keys each preference's saves apart", () => {
    const keys = [
      preferenceKey({ owner: ACCOUNT, name: "workspaces" }),
      preferenceKey({ owner: { kind: "workspace", workspaceId: "acme" }, name: "order" }),
      preferenceKey({ owner: { kind: "board", boardId: "acme" }, name: "order" }),
    ];

    expect(keys).toEqual([
      ["preferences", "account", "workspaces"],
      ["preferences", "workspaces", "acme", "order"],
      ["preferences", "boards", "acme", "order"],
    ]);
  });
});
