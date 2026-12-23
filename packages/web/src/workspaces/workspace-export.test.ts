import type { WorkspaceExport } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { exportFileName } from "./workspace-export";

describe("exportFileName", () => {
  const nameOf = (name: string) =>
    exportFileName({
      exportedAt: "2026-12-24T10:00:00.000Z",
      workspace: { name },
    } as WorkspaceExport);

  it("names the workspace and the day", () => {
    expect(nameOf("Acme Labs")).toBe("acme-labs-2026-12-24.json");
  });

  it("leaves out what file names can't hold, keeping letters of any script", () => {
    expect(nameOf(' ../Diseño: "2"? ')).toBe("diseño-2-2026-12-24.json");
    expect(nameOf("🚀")).toBe("workspace-2026-12-24.json");
  });
});
