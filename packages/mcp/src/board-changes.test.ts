import { describe, expect, it } from "vitest";
import { completeEvents } from "./board-changes";

describe("completeEvents", () => {
  it("names the whole events and keeps the start of the next", () => {
    expect(completeEvents("retry: 2000\n\nevent: ping\ndata: \n\nevent: cha")).toEqual({
      names: ["message", "ping"],
      rest: "event: cha",
    });
  });

  it("reads lines that end in carriage returns too", () => {
    expect(completeEvents('event: change\r\ndata: {"boardId":"b"}\r\n\r\n')).toEqual({
      names: ["change"],
      rest: "",
    });
  });
});
