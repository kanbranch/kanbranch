import type { Preference } from "@kanbranch/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { type FakeApi, fakeApi, json, problem, stubFetch } from "@/testing";
import { ACCOUNT } from "./preferences";
import { usePreference } from "./use-preference";

const COUNT = { owner: ACCOUNT, name: "count", browserKey: "count-before" };

/** A button counting its presses on the account. */
function Counter() {
  const [count, setCount] = usePreference(COUNT, (stored) => Number(stored ?? 0), String);
  return (
    <button type="button" onClick={() => setCount(count + 1)}>
      {count}
    </button>
  );
}

function renderCounter(api: FakeApi): HTMLElement {
  stubFetch(api);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <Counter />
    </QueryClientProvider>,
  );
  return screen.getByRole("button");
}

function saved(value: string): Preference {
  return {
    name: "count",
    workspaceId: null,
    boardId: null,
    value,
    updatedAt: "2026-12-20T10:00:00.000Z",
  };
}

describe("usePreference", () => {
  it("shows changes at once and saves one at a time, leaving out those replaced", async () => {
    const answers: (() => void)[] = [];
    const api = fakeApi().on(
      "PUT /api/v1/preferences/count",
      (body) =>
        new Promise((answer) => {
          const value =
            typeof body === "object" && body !== null && "value" in body ? body.value : "";
          answers.push(() => answer(json(saved(String(value)))));
        }),
    );
    const button = renderCounter(api);
    await waitFor(() => expect(api.sent("GET")).toHaveLength(1));

    fireEvent.click(button);
    await waitFor(() => expect(api.sent("PUT")).toHaveLength(1));
    fireEvent.click(button);
    fireEvent.click(button);

    expect(button.textContent).toBe("3");
    answers.shift()?.();
    await waitFor(() => expect(api.sent("PUT")).toHaveLength(2));
    answers.shift()?.();
    await waitFor(() => expect(answers).toHaveLength(0));
    expect(api.sent("PUT").map(({ body }) => body)).toEqual([{ value: "1" }, { value: "3" }]);
    expect(button.textContent).toBe("3");
  });

  it("starts from what the account keeps", async () => {
    localStorage.setItem("count-before", "5");
    onTestFinished(() => localStorage.clear());
    const api = fakeApi();
    api.preferences.push(saved("8"));
    const button = renderCounter(api);

    await waitFor(() => expect(button.textContent).toBe("8"));
  });

  it("starts from what this browser kept before, while the account has none", async () => {
    localStorage.setItem("count-before", "5");
    onTestFinished(() => localStorage.clear());
    const api = fakeApi();
    const button = renderCounter(api);
    await waitFor(() => expect(api.sent("GET")).toHaveLength(1));

    expect(button.textContent).toBe("5");
  });

  it("says when a change could not be saved, and shows the account's value again", async () => {
    const error = vi.spyOn(toast, "error");
    onTestFinished(() => error.mockRestore());
    const api = fakeApi().on("PUT /api/v1/preferences/count", () =>
      problem({ status: 500, detail: "The database is down." }),
    );
    const button = renderCounter(api);
    await waitFor(() => expect(api.sent("GET")).toHaveLength(1));

    fireEvent.click(button);

    expect(button.textContent).toBe("1");
    await waitFor(() => expect(button.textContent).toBe("0"));
    expect(error).toHaveBeenCalledWith("Could not save this change to your account.", {
      description: "The database is down.",
    });
  });
});
