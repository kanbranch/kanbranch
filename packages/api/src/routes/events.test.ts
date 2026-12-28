import { describe, expect, it, vi } from "vitest";
import { addAgent, hasTestDatabase, seedBoard, useRollbackClient } from "../testing";

/** Reads a response's server-sent messages one at a time, as raw text without the blank line. */
function readMessages(response: Response) {
  if (response.body === null) {
    throw new Error(`Expected an event stream, got status ${response.status} with no body.`);
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  return {
    /** The next message, or `undefined` once the stream ended. */
    async next(): Promise<string | undefined> {
      for (;;) {
        const end = buffer.indexOf("\n\n");
        if (end !== -1) {
          const message = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          return message;
        }
        const { done, value } = await reader.read();
        if (done) {
          return undefined;
        }
        buffer += value;
      }
    },
    /** Leaves the stream, as a closed browser tab would. */
    cancel: () => reader.cancel(),
  };
}

function changeOf(boardId: string): string {
  return `event: change\ndata: ${JSON.stringify({ boardId })}`;
}

describe.skipIf(!hasTestDatabase)("GET /boards/{boardId}/events", () => {
  const withClient = useRollbackClient();

  it("sends a change event for each change to the board, and stops watching on leave", async () => {
    await withClient(async (ada, { events }) => {
      const { boardId } = await seedBoard(ada);
      const other = await seedBoard(ada, "Other");

      const response = await ada.stream(`/boards/${boardId}/events`);
      const messages = readMessages(response);
      try {
        expect(response.status).toBe(200);
        expect(response.headers.get("Content-Type")).toBe("text/event-stream");
        expect(await messages.next()).toBe("retry: 2000");

        events.boards.publish(other.boardId);
        events.boards.publish(boardId);
        expect(await messages.next()).toBe(changeOf(boardId));
        expect(events.boards.watcherCount(boardId)).toBe(1);
      } finally {
        await messages.cancel();
      }
      await vi.waitFor(() => expect(events.boards.watcherCount(boardId)).toBe(0));
    });
  });

  it("lets agents follow a board with their token", async () => {
    await withClient(async (ada, { events, withToken }) => {
      const { workspaceId, boardId } = await seedBoard(ada);
      const agent = await addAgent(ada, workspaceId, "member");

      const messages = readMessages(
        await withToken(agent.secret).stream(`/boards/${boardId}/events`),
      );
      try {
        expect(await messages.next()).toBe("retry: 2000");
        events.boards.publish(boardId);
        expect(await messages.next()).toBe(changeOf(boardId));
      } finally {
        await messages.cancel();
      }
    });
  });

  it("answers 404 for a board outside the caller's workspaces, without streaming", async () => {
    await withClient(async (ada, { events, signUp }) => {
      const { boardId } = await seedBoard(ada);
      const bob = await signUp("Bob");

      const response = await bob.stream(`/boards/${boardId}/events`);

      expect(response.status).toBe(404);
      expect(response.headers.get("Content-Type")).toBe("application/problem+json");
      await response.body?.cancel();
      expect(events.boards.watcherCount(boardId)).toBe(0);
    });
  });

  it("ends when the server closes its events", async () => {
    await withClient(async (ada, { events }) => {
      const { boardId } = await seedBoard(ada);
      const messages = readMessages(await ada.stream(`/boards/${boardId}/events`));

      expect(await messages.next()).toBe("retry: 2000");
      events.close();

      expect(await messages.next()).toBeUndefined();
    });
  });
});

describe.skipIf(!hasTestDatabase)("GET /boards/{boardId}/events with short limits", () => {
  const withClient = useRollbackClient({ heartbeatMs: 20, maxDurationMs: 150, maxPerAccount: 2 });

  it("sends ping events, then ends at its age limit", async () => {
    await withClient(async (ada, { events }) => {
      const { boardId } = await seedBoard(ada);
      const messages = readMessages(await ada.stream(`/boards/${boardId}/events`));

      const received: string[] = [];
      let message = await messages.next();
      while (message !== undefined) {
        received.push(message);
        message = await messages.next();
      }

      expect(received[0]).toBe("retry: 2000");
      expect(received).toContain("event: ping\ndata: ");
      expect(events.boards.watcherCount(boardId)).toBe(0);
    });
  });
});

describe.skipIf(!hasTestDatabase)("open event streams", () => {
  const withClient = useRollbackClient({
    heartbeatMs: 1000,
    maxDurationMs: 60_000,
    maxPerAccount: 2,
  });

  it("are limited per account, until one closes", async () => {
    await withClient(async (ada, { signUp }) => {
      const { boardId } = await seedBoard(ada);
      const board = readMessages(await ada.stream(`/boards/${boardId}/events`));
      const viewer = readMessages(await ada.stream("/events"));
      const bob = await signUp("Bob");
      try {
        expect((await ada.stream("/events")).status).toBe(429);
        await (await bob.stream("/events")).body?.cancel();

        await board.cancel();
        await vi.waitFor(async () => {
          const again = await ada.stream("/events");
          await again.body?.cancel();
          expect(again.status).toBe(200);
        });
      } finally {
        await viewer.cancel();
      }
    });
  });
});

describe.skipIf(!hasTestDatabase)("GET /events", () => {
  const withClient = useRollbackClient();

  it("sends an event for each change to the viewer's workspaces, and only theirs", async () => {
    await withClient(async (ada, { events, signUp }) => {
      const { workspaceId } = await seedBoard(ada);
      const bob = await signUp("Bob");
      const elsewhere = await seedBoard(bob, "Bob's");

      const messages = readMessages(await ada.stream("/events"));
      try {
        expect(await messages.next()).toBe("retry: 2000");
        events.workspaces.publish(elsewhere.workspaceId);
        events.workspaces.publish(workspaceId);
        expect(await messages.next()).toBe(
          `event: workspace\ndata: ${JSON.stringify({ workspaceId })}`,
        );
        expect(events.workspaces.watcherCount(elsewhere.workspaceId)).toBe(0);
      } finally {
        await messages.cancel();
      }
      await vi.waitFor(() => expect(events.workspaces.watcherCount(workspaceId)).toBe(0));
    });
  });

  it("follows a board too when given one", async () => {
    await withClient(async (ada, { events }) => {
      const { boardId } = await seedBoard(ada);

      const messages = readMessages(await ada.stream(`/events?boardId=${boardId}`));
      try {
        expect(await messages.next()).toBe("retry: 2000");
        events.boards.publish(boardId);
        expect(await messages.next()).toBe(`event: board\ndata: ${JSON.stringify({ boardId })}`);
      } finally {
        await messages.cancel();
      }
    });
  });

  it("ends once the viewer joins or leaves a workspace, after saying so", async () => {
    await withClient(async (ada, { events }) => {
      const { workspaceId } = await seedBoard(ada);
      const messages = readMessages(await ada.stream("/events"));

      expect(await messages.next()).toBe("retry: 2000");
      events.members.publish(ada.userId);

      expect(await messages.next()).toBe("event: workspaces\ndata: {}");
      expect(await messages.next()).toBeUndefined();
      await vi.waitFor(() => expect(events.workspaces.watcherCount(workspaceId)).toBe(0));
    });
  });

  it("answers 404 for a board outside the viewer's workspaces, without streaming", async () => {
    await withClient(async (ada, { events, signUp }) => {
      const { boardId } = await seedBoard(ada);
      const bob = await signUp("Bob");

      const response = await bob.stream(`/events?boardId=${boardId}`);

      expect(response.status).toBe(404);
      await response.body?.cancel();
      expect(events.boards.watcherCount(boardId)).toBe(0);
    });
  });
});
