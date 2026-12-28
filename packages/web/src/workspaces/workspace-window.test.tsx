import type { Agent, Member, Workspace } from "@kanbranch/api-client";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { type FakeApi, fakeApi, fixtureWorkspace, json, renderApp } from "@/testing";

const PAGE = "/workspaces/workspace";
const MEMBER = "/api/v1/workspaces/workspace/members/bea";

const ADA: Member = {
  userId: "ada",
  name: "Ada",
  email: "ada@example.com",
  role: "owner",
  joinedAt: "2026-12-06T10:00:00.000Z",
};
const BEA: Member = {
  ...ADA,
  userId: "bea",
  name: "Bea",
  email: "bea@example.com",
  role: "member",
};

function apiFor(workspace: Workspace = fixtureWorkspace()): FakeApi {
  return fakeApi()
    .on("GET /api/v1/workspaces", () => json({ items: [workspace] }))
    .on("GET /api/v1/workspaces/workspace", () => json(workspace))
    .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [] }))
    .on("GET /api/v1/workspaces/workspace/members", () => json({ items: [ADA, BEA] }))
    .on("GET /api/v1/workspaces/workspace/invitations", () => json({ items: [] }))
    .on("GET /api/v1/workspaces/workspace/agents", () => json({ items: [] }));
}

async function bar() {
  return within(await screen.findByRole("navigation", { name: "Workspace" }));
}

async function openPanel(name: RegExp | string): Promise<HTMLElement> {
  fireEvent.click(await (await bar()).findByRole("button", { name }));
  return screen.findByRole("dialog");
}

describe("WorkspaceWindow", () => {
  it("switches panels from the bar and its tabs in the same window", async () => {
    renderApp(PAGE, apiFor());

    const window = await openPanel(/^Members/);
    expect(window.getAttribute("aria-labelledby")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Members" })).toBe(window);
    expect((await bar()).getByRole("button", { name: /^Members/ }).ariaPressed).toBe("true");

    fireEvent.click((await bar()).getByRole("button", { name: /^Agents/ }));
    expect(await screen.findByRole("dialog", { name: "Agents" })).toBe(window);
    expect((await bar()).getByRole("button", { name: /^Members/ }).ariaPressed).toBe("false");

    expect(
      within(window)
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["Members", "Agents", "Settings", "Columns", "Levels", "Tags"]);
    fireEvent.click(within(window).getByRole("tab", { name: "Settings" }));
    expect(await screen.findByRole("dialog", { name: "Workspace settings" })).toBe(window);
    expect((await bar()).getByRole("button", { name: "Workspace settings" }).ariaPressed).toBe(
      "true",
    );
  });

  it("closes with the button of its panel, Escape, or a move to another page", async () => {
    const router = renderApp(PAGE, apiFor());

    await openPanel(/^Agents/);
    fireEvent.click((await bar()).getByRole("button", { name: /^Agents/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await openPanel(/^Agents/);
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await openPanel(/^Agents/);
    await router.navigate({ to: "/" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("lists the members and adds one by email", async () => {
    const cy: Member = { ...BEA, userId: "cy", name: "Cy", email: "cy@example.com" };
    const api = apiFor().on("POST /api/v1/workspaces/workspace/members", () => json(cy, 201));
    renderApp(PAGE, api);

    const window = within(await openPanel(/^Members/));
    const list = within(await window.findByRole("list", { name: "Members" }));
    expect(list.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "AAda (you)ada@example.comOwner",
      "BBeabea@example.comMember",
    ]);

    fireEvent.change(window.getByRole("textbox", { name: "Email" }), {
      target: { value: "cy@example.com" },
    });
    fireEvent.click(window.getByRole("button", { name: "Invite" }));

    await waitFor(() =>
      expect(api.sent("POST")).toEqual([
        {
          method: "POST",
          path: "/api/v1/workspaces/workspace/members",
          body: { email: "cy@example.com", role: "member" },
        },
      ]),
    );
  });

  it("invites someone without an account, sends it again, and cancels it", async () => {
    const invitation = {
      id: "invitation",
      email: "cy@example.com",
      role: "member",
      sentAt: "2026-12-26T10:00:00.000Z",
      expiresAt: "2027-01-25T10:00:00.000Z",
    };
    let items: unknown[] = [];
    const api = apiFor()
      .on("GET /api/v1/workspaces/workspace/invitations", () => json({ items }))
      .on("POST /api/v1/workspaces/workspace/members", () => {
        items = [invitation];
        return json(invitation, 202);
      })
      .on("DELETE /api/v1/workspaces/workspace/invitations/invitation", () => {
        items = [];
        return new Response(null, { status: 204 });
      });
    renderApp(PAGE, api);
    const window = within(await openPanel(/^Members/));
    const choose = async (name: string) => {
      fireEvent.click(await window.findByRole("button", { name: /^Role of cy@example.com/ }));
      fireEvent.click(await screen.findByRole("menuitem", { name }));
    };

    fireEvent.change(await window.findByRole("textbox", { name: "Email" }), {
      target: { value: "cy@example.com" },
    });
    fireEvent.click(window.getByRole("button", { name: "Invite" }));
    const list = within(await window.findByRole("list", { name: "Invitations" }));
    expect(list.getByText("cy@example.com")).toBeDefined();
    expect(list.getByText(/^Invited, until/)).toBeDefined();

    await choose("Send again");
    await waitFor(() => expect(api.sent("POST")).toHaveLength(2));
    await choose("Cancel invitation");
    await waitFor(() => expect(window.queryByRole("list", { name: "Invitations" })).toBeNull());
  });

  it("changes a member's role from the pill beside them", async () => {
    const api = apiFor().on("PATCH /api/v1/workspaces/workspace/members/bea", () =>
      json({ ...BEA, role: "admin" }),
    );
    renderApp(PAGE, api);

    const window = within(await openPanel(/^Members/));
    fireEvent.click(await window.findByRole("button", { name: "Role of Bea: Member" }));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Admin" }));

    await waitFor(() =>
      expect(api.sent("PATCH")).toEqual([
        {
          method: "PATCH",
          path: "/api/v1/workspaces/workspace/members/bea",
          body: { role: "admin" },
        },
      ]),
    );
  });

  it.each([
    {
      does: "demoted",
      item: { role: "menuitemradio", name: "Member" },
      fate: /^Revoke them/,
      confirm: "Change role",
      sends: { method: "PATCH", path: MEMBER, body: { role: "member", revokeTokens: true } },
    },
    {
      does: "removed",
      item: { role: "menuitem", name: "Remove from workspace" },
      fate: /^Revoke them/,
      confirm: "Remove",
      sends: { method: "DELETE", path: `${MEMBER}?revokeTokens=true` },
    },
    {
      does: "removed, keeping them",
      item: { role: "menuitem", name: "Remove from workspace" },
      fate: /^Keep them/,
      confirm: "Remove",
      sends: { method: "DELETE", path: MEMBER },
    },
  ])("offers to revoke the tokens of someone $does", async ({ item, fate, confirm, sends }) => {
    const admin: Member = { ...BEA, role: "admin" };
    const agent: Agent = {
      id: "planner",
      workspaceId: "workspace",
      name: "Planner",
      role: "admin",
      createdAt: "2026-12-06T10:00:00.000Z",
      tokens: [
        {
          id: "token",
          hint: "kb_ab",
          createdBy: { id: "bea", name: "Bea", kind: "person" },
          createdAt: "2026-12-06T10:00:00.000Z",
          lastUsedAt: null,
          expiresAt: null,
        },
      ],
    };
    const removed = () => new Response(null, { status: 204 });
    const api = apiFor()
      .on("GET /api/v1/workspaces/workspace/members", () => json({ items: [ADA, admin] }))
      .on("GET /api/v1/workspaces/workspace/agents", () => json({ items: [agent] }))
      .on(`PATCH ${MEMBER}`, () => json(BEA))
      .on(`DELETE ${MEMBER}`, removed)
      .on(`DELETE ${MEMBER}?revokeTokens=true`, removed);
    renderApp(PAGE, api);

    const window = within(await openPanel(/^Members/));
    fireEvent.click(await window.findByRole("button", { name: "Role of Bea: Admin" }));
    fireEvent.click(await screen.findByRole(item.role, { name: item.name }));
    const question = within(await screen.findByRole("alertdialog"));
    await waitFor(() => expect(screen.queryByRole("menu", { hidden: true })).toBeNull());
    expect(await question.findByText("Bea issued tokens for Planner.")).toBeDefined();
    fireEvent.click(question.getByRole("radio", { name: fate }));
    fireEvent.click(question.getByRole("button", { name: confirm }));

    await waitFor(() => expect(api.sent(sends.method)).toMatchObject([sends]));
  });

  it("says who sent invitations, and offers to cancel those of someone removed", async () => {
    const invitation = {
      id: "invitation",
      email: "cy@example.com",
      role: "member",
      createdBy: { id: "bea", name: "Bea", kind: "person" },
      sentAt: "2026-12-26T10:00:00.000Z",
      expiresAt: "2027-01-25T10:00:00.000Z",
    };
    const api = apiFor()
      .on("GET /api/v1/workspaces/workspace/invitations", () => json({ items: [invitation] }))
      .on(`DELETE ${MEMBER}?cancelInvitations=true`, () => new Response(null, { status: 204 }));
    renderApp(PAGE, api);

    const window = within(await openPanel(/^Members/));
    expect(await window.findByText(/^Invited by Bea, until/)).toBeDefined();
    fireEvent.click(window.getByRole("button", { name: "Role of Bea: Member" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remove from workspace" }));
    const question = within(await screen.findByRole("alertdialog"));
    await waitFor(() => expect(screen.queryByRole("menu", { hidden: true })).toBeNull());
    const choice = question.getByRole("group", {
      name: "Bea invited cy@example.com, not joined yet.",
    });
    expect(within(choice).getByRole("radio", { name: /^Cancel them/ }).ariaChecked).toBe("true");
    fireEvent.click(question.getByRole("button", { name: "Remove" }));

    await waitFor(() =>
      expect(api.sent("DELETE")).toMatchObject([{ path: `${MEMBER}?cancelInvitations=true` }]),
    );
  });

  it("adds an agent from the empty list and shows its token once", async () => {
    const agent: Agent = {
      id: "planner",
      workspaceId: "workspace",
      name: "Planner",
      role: "member",
      createdAt: "2026-12-06T10:00:00.000Z",
      tokens: [],
    };
    const api = apiFor().on("POST /api/v1/workspaces/workspace/agents", () =>
      json(
        {
          agent,
          token: {
            id: "token",
            hint: "kb_ab",
            createdAt: "",
            lastUsedAt: null,
            expiresAt: null,
            secret: "kb_secret",
          },
        },
        201,
      ),
    );
    renderApp(PAGE, api);

    const window = within(await openPanel(/^Agents/));
    expect(await window.findByText("No agents yet")).toBeDefined();
    fireEvent.click(window.getByRole("button", { name: "Add agent" }));
    fireEvent.change(window.getByRole("textbox", { name: "Agent name" }), {
      target: { value: "Planner" },
    });
    fireEvent.click(window.getByRole("button", { name: "Add" }));

    const issued = await screen.findByRole("dialog", { name: "Token for Planner" });
    expect(within(issued).getByDisplayValue("kb_secret")).toBeDefined();
    expect(api.sent("POST")).toEqual([
      {
        method: "POST",
        path: "/api/v1/workspaces/workspace/agents",
        body: { name: "Planner", role: "member", tokenExpiresAt: null },
      },
    ]);
  });

  it("issues tokens that expire, and shows when tokens expire", async () => {
    const agent: Agent = {
      id: "planner",
      workspaceId: "workspace",
      name: "Planner",
      role: "member",
      createdAt: "2026-12-06T10:00:00.000Z",
      tokens: [
        {
          id: "old",
          hint: "kb_old",
          createdAt: "2026-01-01T10:00:00.000Z",
          lastUsedAt: null,
          expiresAt: "2026-02-01T10:00:00.000Z",
        },
      ],
    };
    const api = apiFor()
      .on("GET /api/v1/workspaces/workspace/agents", () => json({ items: [agent] }))
      .on("POST /api/v1/agents/planner/tokens", () =>
        json(
          {
            id: "new",
            hint: "kb_new",
            createdAt: "",
            lastUsedAt: null,
            expiresAt: null,
            secret: "kb_secret",
          },
          201,
        ),
      );
    renderApp(PAGE, api);

    const window = within(await openPanel(/^Agents/));
    expect((await window.findByText(/^Expired/)).className).toContain("text-destructive");
    fireEvent.click(window.getByRole("button", { name: "New token for Planner" }));
    const menu = await screen.findByRole("menu");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Expires in 30 days" }));

    expect(await screen.findByRole("dialog", { name: "Token for Planner" })).toBeDefined();
    const [issued] = api.sent("POST");
    expect(issued?.path).toBe("/api/v1/agents/planner/tokens");
    const body = issued?.body as { expiresAt: string } | undefined;
    const days = (Date.parse(body?.expiresAt ?? "") - Date.now()) / (24 * 60 * 60 * 1000);
    expect(days).toBeCloseTo(30, 2);
  });

  it("renames the workspace on Enter", async () => {
    const api = apiFor().on("PATCH /api/v1/workspaces/workspace", (body) =>
      json(fixtureWorkspace(body as Partial<Workspace>)),
    );
    renderApp(PAGE, api);

    const window = within(await openPanel("Workspace settings"));
    const name = window.getByRole("textbox", { name: "Name" });
    fireEvent.change(name, { target: { value: " Acme Labs " } });
    fireEvent.submit(name);

    expect(await screen.findByRole("heading", { name: "Acme Labs", level: 1 })).toBeDefined();
    expect(api.sent("PATCH")).toEqual([
      { method: "PATCH", path: "/api/v1/workspaces/workspace", body: { name: "Acme Labs" } },
    ]);
  });

  it("focuses itself when it opens on the settings, not the name", async () => {
    renderApp(PAGE, apiFor());

    const window = await openPanel("Workspace settings");

    await waitFor(() => expect(document.activeElement).toBe(window));
    expect(within(window).getByRole("textbox", { name: "Name" })).toBeDefined();
  });

  it("undoes an edit of the name on Escape, and closes on the next", async () => {
    renderApp(PAGE, apiFor());

    const window = within(await openPanel("Workspace settings"));
    const name = window.getByRole("textbox", { name: "Name" });
    fireEvent.change(name, { target: { value: "Acme Labs" } });
    fireEvent.keyDown(name, { key: "Escape" });

    expect(name).toHaveProperty("value", "Acme");
    expect(screen.getByRole("dialog")).toBeDefined();
    fireEvent.keyDown(name, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("closes only the form of a new agent on Escape", async () => {
    renderApp(PAGE, apiFor());

    const window = within(await openPanel(/^Agents/));
    fireEvent.click(await window.findByRole("button", { name: "Add agent" }));
    fireEvent.keyDown(window.getByRole("textbox", { name: "Agent name" }), { key: "Escape" });

    await waitFor(() => expect(window.queryByRole("textbox")).toBeNull());
    expect(screen.getByRole("dialog", { name: "Agents" })).toBeDefined();
    await waitFor(() =>
      expect(document.activeElement).toBe(window.getByRole("button", { name: "Add agent" })),
    );
  });

  it("deletes the workspace once its name is typed, then goes home", async () => {
    const workspaces = [fixtureWorkspace()];
    const api = apiFor()
      .on("GET /api/v1/workspaces", () => json({ items: workspaces }))
      .on("DELETE /api/v1/workspaces/workspace", () => {
        workspaces.shift();
        return new Response(null, { status: 204 });
      });
    const router = renderApp(PAGE, api);

    const window = within(await openPanel("Workspace settings"));
    fireEvent.click(window.getByRole("button", { name: "Delete workspace" }));
    const question = within(await screen.findByRole("alertdialog", { name: "Delete Acme?" }));
    const field = question.getByRole("textbox", { name: "Type Acme to confirm." });
    const confirm = question.getByRole("button", { name: "Delete workspace" });
    expect(confirm).toHaveProperty("disabled", true);

    fireEvent.change(field, { target: { value: "acme" } });
    fireEvent.submit(field);
    expect(confirm).toHaveProperty("disabled", true);
    expect(api.sent("DELETE")).toEqual([]);

    fireEvent.change(field, { target: { value: "Acme " } });
    expect(confirm).toHaveProperty("disabled", false);
    fireEvent.submit(field);

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.sent("DELETE")).toHaveLength(1);
  });

  it("downloads the workspace's data as a file", async () => {
    const data = { exportedAt: "2026-12-24T10:00:00.000Z", workspace: { name: "Acme" } };
    const api = apiFor().on("GET /api/v1/workspaces/workspace/export", () => json(data));
    // jsdom has no object URLs and doesn't download.
    const blobs: Blob[] = [];
    vi.stubGlobal(
      "URL",
      Object.assign(class extends URL {}, {
        createObjectURL: (blob: Blob) => `blob:${blobs.push(blob)}`,
        revokeObjectURL: () => {},
      }),
    );
    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    onTestFinished(() => {
      vi.unstubAllGlobals();
      click.mockRestore();
    });
    renderApp(PAGE, api);

    const window = within(await openPanel("Workspace settings"));
    fireEvent.click(window.getByRole("button", { name: "Export workspace" }));

    await waitFor(() => expect(names).toEqual(["acme-2026-12-24.json"]));
    expect(JSON.parse((await blobs[0]?.text()) ?? "")).toEqual(data);
  });

  it("says why the workspace could not be exported", async () => {
    const problem = { type: "about:blank", title: "Forbidden", status: 403, detail: "Not you." };
    const shown = vi.spyOn(toast, "error");
    onTestFinished(() => shown.mockRestore());
    renderApp(
      PAGE,
      apiFor().on("GET /api/v1/workspaces/workspace/export", () => json(problem, 403)),
    );

    const window = within(await openPanel("Workspace settings"));
    fireEvent.click(window.getByRole("button", { name: "Export workspace" }));

    await waitFor(() =>
      expect(shown).toHaveBeenCalledWith("Could not export Acme.", { description: "Not you." }),
    );
  });

  it("offers members neither renaming, exporting nor deleting", async () => {
    renderApp(PAGE, apiFor(fixtureWorkspace({ role: "member" })));

    const window = within(await openPanel("Workspace settings"));
    expect(window.getByText(/Only owners and admins can rename or export/)).toBeDefined();
    expect(window.queryByRole("textbox")).toBeNull();
    expect(window.queryByRole("button", { name: "Export workspace" })).toBeNull();
    expect(window.queryByRole("button", { name: "Delete workspace" })).toBeNull();
  });
});
