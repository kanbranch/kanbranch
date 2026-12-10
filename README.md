# KanBranch

A self-hosted kanban board where cards form a dependency graph, like the skill trees in games. A card unlocks once its prerequisites meet a rule you choose: all of them done, any one of them, or at least a few. Teams work on the boards in the browser, and AI agents work on the same boards through an MCP server.

## What it does

- **Two views of every board.** A kanban with columns you name and order, and a tree that shows which cards wait on which.
- **Unlock rules.** Each card can wait on all, any or at least _n_ of its prerequisites, in groups nested as deep as you need. Locked cards say what they are waiting on.
- **A lock policy per board.** Refuse moving a locked card forward, or allow it with a warning.
- **No loops.** A link that would make a card wait on itself is refused, in the browser while you drag and again on the server.
- **Live updates.** Everyone on a board sees changes as they happen.
- **Workspaces and roles.** Owners, admins and members, and agents with their own API tokens and roles.

## Run it

KanBranch runs as two containers, the app and PostgreSQL. With Docker and Compose:

```sh
cd deploy
cp .env.example .env   # set PUBLIC_URL, AUTH_SECRET and POSTGRES_PASSWORD
docker compose up --detach --build
```

[docs/self-hosting.md](docs/self-hosting.md) covers HTTPS, upgrades and backups.

## Connect an agent

Agents use KanBranch through its MCP server. They can list boards and the cards ready to start, create, edit and move cards, link prerequisites and set unlock rules, with exactly the permissions of their role.

1. In KanBranch, open your workspace's **Agents** page, create an agent and copy its token. It is shown only once.
2. In a clone of this repository, run `pnpm install` (Node 22.12 or newer, and pnpm).
3. Add the server to your agent. With Claude Code:

   ```sh
   claude mcp add kanbranch \
     -e KANBRANCH_URL=https://kanbranch.example.com \
     -e KANBRANCH_TOKEN=kb_... \
     -- pnpm --silent --dir /path/to/kanbranch mcp
   ```

   Clients configured with JSON take the same command:

   ```json
   {
     "mcpServers": {
       "kanbranch": {
         "command": "pnpm",
         "args": ["--silent", "--dir", "/path/to/kanbranch", "mcp"],
         "env": {
           "KANBRANCH_URL": "https://kanbranch.example.com",
           "KANBRANCH_TOKEN": "kb_..."
         }
       }
     }
   }
   ```

   On Windows, clients that can't start `pnpm` directly take `"command": "cmd"` with `"/c", "pnpm"` in front of the arguments.

## Develop

You need Node 22.12 or newer, pnpm and Docker.

```sh
pnpm install
cp .env.example .env
pnpm db:up        # development PostgreSQL
pnpm db:migrate
pnpm db:seed      # optional: a demo board for demo@kanbranch.dev / kanbranch-demo
pnpm dev:api      # API on http://127.0.0.1:3000
pnpm dev:web      # web app on http://127.0.0.1:5173
```

If another program holds port 5432 or 3000, set `POSTGRES_PORT` or `PORT` in `.env` (see `.env.example`).

Before a pull request, `pnpm typecheck`, `pnpm lint` and `pnpm test` must pass. The code is TypeScript throughout, in pnpm workspaces:

| Package      | What it holds                                                                        |
| ------------ | ------------------------------------------------------------------------------------ |
| `core`       | Domain logic shared by server and browser: the dependency graph, unlock rules, locks |
| `db`         | Drizzle schema and migrations                                                        |
| `api`        | The Hono server, with its OpenAPI document, `openapi.json`                           |
| `api-client` | Typed API client generated from that document                                        |
| `web`        | The React app                                                                        |
| `mcp`        | The MCP server, a client of the API                                                  |
| `notices`    | Build-time notices of the licenses of the packages bundled into the app              |

See [CONTRIBUTING.md](CONTRIBUTING.md) to send a change.

## License

KanBranch is licensed under the [GNU Affero General Public License v3.0](LICENSE). You may use, change and host it, commercially too. If you let people use a changed version over a network, you must offer them its source code under the same license.

The API client in `packages/api-client` is licensed under the [MIT License](packages/api-client/LICENSE), so you can build it into your own software under any license.

To use KanBranch without the AGPL's terms, for example in a product whose changes you keep private, commercial licenses are available from the maintainer.

Copyright (C) 2026 Edgar Gracia
