import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IssuedTokenDialog } from "./issued-token-dialog";

const issued = { agentName: "Planner", secret: "kb_secret-value" };

describe("IssuedTokenDialog", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the secret once and copies it", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<IssuedTokenDialog issued={issued} open onClose={() => {}} />);

    expect(await screen.findByRole("alertdialog", { name: "Token for Planner" })).toBeDefined();
    expect(screen.getByRole("textbox", { name: "Token" })).toHaveProperty(
      "value",
      "kb_secret-value",
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy the token" }));

    expect(writeText).toHaveBeenCalledWith("kb_secret-value");
  });

  it("shows how to connect an agent with the token, on this page's origin", async () => {
    const writeText = vi.fn((_text: string) => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<IssuedTokenDialog issued={issued} open onClose={() => {}} />);
    const url = `${window.location.origin}/api/mcp`;
    const command = `claude mcp add --transport http kanbranch ${url} --header "Authorization: Bearer kb_secret-value"`;

    expect(await screen.findByRole("region", { name: "Connect the agent" })).toBeDefined();
    expect(screen.getByText(url)).toBeDefined();
    expect(screen.getByText(command)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Copy the command" }));
    fireEvent.click(screen.getByRole("button", { name: "Copy the configuration" }));

    expect(writeText).toHaveBeenNthCalledWith(1, command);
    expect(JSON.parse(writeText.mock.calls[1]?.[0] ?? "")).toEqual({
      mcpServers: {
        kanbranch: { type: "http", url, headers: { Authorization: "Bearer kb_secret-value" } },
      },
    });
  });

  it("closes through Done only", async () => {
    const onClose = vi.fn();
    render(<IssuedTokenDialog issued={issued} open onClose={onClose} />);
    const dialog = await screen.findByRole("alertdialog");

    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    expect(onClose).toHaveBeenCalledOnce();
  });
});
