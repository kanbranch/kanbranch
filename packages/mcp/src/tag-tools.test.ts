import type { Tag } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { IDS } from "./fixture";
import { fakeApi, json, useMcpClients } from "./testing";

const NEW_TAG = "01900000-0000-7000-8000-000000000020";

function noContent(): Response {
  return new Response(null, { status: 204 });
}

describe("tag tools", () => {
  const connect = useMcpClients();

  it("update_tag makes a tag the workspace lacks, with the color given", async () => {
    const api = fakeApi().on(`POST /api/v1/workspaces/${IDS.workspace}/tags`, (body) =>
      json({ id: NEW_TAG, ...(body as Omit<Tag, "id">) }, 201),
    );
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "update_tag",
      arguments: { name: " docs ", color: "green" },
    });

    expect(result.structuredContent).toEqual({ name: "docs", color: "green", made: true });
    expect(api.requests.at(-1)?.body).toEqual({ name: "docs", color: "green" });
  });

  it("update_tag renames and recolors a tag found whatever its case", async () => {
    const api = fakeApi().on(`PATCH /api/v1/tags/${IDS.ui}`, (body) =>
      json({ id: IDS.ui, name: "UI", color: "blue", ...(body as Partial<Tag>) }),
    );
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "update_tag",
      arguments: { name: "ui", newName: "Frontend", color: "purple" },
    });

    expect(result.structuredContent).toEqual({ name: "Frontend", color: "purple", made: false });
    expect(api.requests.at(-1)?.body).toEqual({ name: "Frontend", color: "purple" });
    const unchanged = await client.callTool({ name: "update_tag", arguments: { name: "BUG" } });
    expect(unchanged.structuredContent).toEqual({ name: "bug", color: "red", made: false });
  });

  it("update_tag won't rename a tag the workspace lacks, and names those it has", async () => {
    const client = await connect(fakeApi().send);

    const result = await client.callTool({
      name: "update_tag",
      arguments: { name: "docs", newName: "Guides" },
    });

    expect(result).toMatchObject({
      isError: true,
      content: [{ type: "text", text: `No tag is named "docs". The workspace's tags: bug, UI.` }],
    });
    const comma = await client.callTool({ name: "update_tag", arguments: { name: "a,b" } });
    expect(comma.isError).toBe(true);
  });

  it("delete_tag deletes the tag named, whatever its case", async () => {
    const api = fakeApi().on(`DELETE /api/v1/tags/${IDS.bug}`, noContent);
    const client = await connect(api.send);

    const result = await client.callTool({ name: "delete_tag", arguments: { name: "Bug" } });

    expect(result.structuredContent).toEqual({ deletedTag: "bug" });
    expect(api.requests.at(-1)).toMatchObject({
      method: "DELETE",
      path: `/api/v1/tags/${IDS.bug}`,
    });
  });
});
