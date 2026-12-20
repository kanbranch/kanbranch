import type { Agent } from "@kanbranch/api-client";
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type FakeApi, fakeApi, fixtureWorkspace, json, renderApp } from "@/testing";

const PLANNER: Agent = {
  id: "planner",
  workspaceId: "workspace",
  name: "Planner",
  role: "member",
  createdAt: "2026-12-06T10:00:00.000Z",
  tokens: [],
};

/** A workspace with one agent, whom the API gives a token. */
function apiFor(): FakeApi {
  const workspace = fixtureWorkspace();
  return fakeApi()
    .on("GET /api/v1/workspaces", () => json({ items: [workspace] }))
    .on("GET /api/v1/workspaces/workspace", () => json(workspace))
    .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [] }))
    .on("GET /api/v1/workspaces/workspace/agents", () => json({ items: [PLANNER] }))
    .on("POST /api/v1/agents/planner/tokens", () =>
      json(
        {
          id: "token",
          hint: "kb_sec",
          createdAt: "2026-12-06T10:00:00.000Z",
          lastUsedAt: null,
          expiresAt: null,
          secret: "kb_secret-value",
        },
        201,
      ),
    );
}

/** Opens the workspace's agents and issues Planner a token that never expires. */
async function issueToken(): Promise<HTMLElement> {
  renderApp("/workspaces/workspace", apiFor());
  const bar = within(await screen.findByRole("navigation", { name: "Workspace" }));
  fireEvent.click(await bar.findByRole("button", { name: /^Agents/ }));
  fireEvent.click(await screen.findByRole("button", { name: "New token for Planner" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Never expires" }));
  return screen.findByRole("dialog", { name: "Token for Planner" });
}

describe("AgentTokenWindow", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the secret once and copies it", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });

    const window = within(await issueToken());
    expect(window.getByRole("textbox", { name: "Token" })).toHaveProperty(
      "value",
      "kb_secret-value",
    );
    fireEvent.click(window.getByRole("button", { name: "Copy the token" }));

    expect(writeText).toHaveBeenCalledWith("kb_secret-value");
  });

  it("shows how to connect an agent with the token, on this page's origin", async () => {
    const writeText = vi.fn((_text: string) => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const url = `${globalThis.location.origin}/api/mcp`;
    const command = `claude mcp add --transport http kanbranch ${url} --header "Authorization: Bearer kb_secret-value"`;

    const window = within(await issueToken());
    expect(window.getByRole("region", { name: "Connect the agent" })).toBeDefined();
    expect(window.getByText(url)).toBeDefined();
    expect(window.getByText(command)).toBeDefined();
    fireEvent.click(window.getByRole("button", { name: "Copy the command" }));
    fireEvent.click(window.getByRole("button", { name: "Copy the configuration" }));

    expect(writeText).toHaveBeenNthCalledWith(1, command);
    expect(JSON.parse(writeText.mock.calls[1]?.[0] ?? "")).toEqual({
      mcpServers: {
        kanbranch: { type: "http", url, headers: { Authorization: "Bearer kb_secret-value" } },
      },
    });
  });

  it.each(["Done", "Close"])("goes back to the workspace's agents through %s", async (button) => {
    const window = within(await issueToken());

    fireEvent.click(window.getByRole("button", { name: button }));

    expect(await screen.findByRole("dialog", { name: "Agents" })).toBeDefined();
    expect(screen.queryByRole("dialog", { name: "Token for Planner" })).toBeNull();
  });
});
