<div align="center">

<img alt="" src="packages/web/public/favicon.svg" width="96">

# KanBranch

### Open source graph-based kanban<br>For people and agents

A self-hosted kanban board where cards form a dependency graph.

[kanbranch.com](https://kanbranch.com)

[![Support KanBranch on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/P6G32DDLK2)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/kanban-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="assets/kanban-light.png">
  <img alt="The kanban view of a board: columns of cards with their priority, complexity and tags, and what the locked ones wait on" src="assets/kanban-dark.png">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/tree-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="assets/tree-light.png">
  <img alt="The tree view of a board: its cards in lanes by tag, joined by links from each prerequisite to the cards that require it" src="assets/tree-dark.png">
</picture>

<br>

- **Unlock rules.** Cards stay locked until their prerequisites meet a rule the user defines.
- **MCP server.** AI agents work on the same boards as people.
- **Decoupled frontend.** The web app and the MCP server both use the same HTTP API.
- **Two views of every board.** A classic kanban board and a tree that shows which cards wait on which.
- **Live updates.** Everyone on a board sees changes as they happen.
- **History.** Each board lists who changed what, people and agents alike.
- **Undo and restore.** Users can take back their last changes, and bring deleted cards back for 30 days.
- **Tags, priorities and complexity.** Filter a board by tags, sort its columns, and arrange its tree in lanes by any of them.
- **Workspaces and roles.** Owners, admins and members, and agents with their own API tokens and roles.

## Run it

KanBranch runs in containers: the app, PostgreSQL and a service that backs it up. With Docker and Compose:

```sh
git clone https://github.com/kanbranch/kanbranch.git
cd kanbranch/deploy
cp .env.example .env   # set PUBLIC_URL, AUTH_SECRET and both database passwords
docker compose up --detach
```

[docs/self-hosting.md](docs/self-hosting.md) covers email, single sign-on, HTTPS, logs, upgrades, backups and how long deleted cards are kept.

## Connect an agent

Agents use KanBranch through its MCP server, which KanBranch serves at `/api/mcp`. They can list boards and the cards ready to start, create, edit and move cards, link prerequisites and set unlock rules, read a board's history and restore deleted cards, with the permissions of their role. Agents with the admin role make boards too.

1. In KanBranch, open the workspace, choose **Agents** in its bar, add an agent and copy its token. It is shown only once.
2. Add the server to the agent, with the token in an `Authorization` header. With Claude Code:

   ```sh
   claude mcp add --transport http kanbranch https://kanbranch.example.com/api/mcp \
     --header "Authorization: Bearer kb_..."
   ```

   Clients configured with JSON:

   ```json
   {
     "mcpServers": {
       "kanbranch": {
         "type": "http",
         "url": "https://kanbranch.example.com/api/mcp",
         "headers": { "Authorization": "Bearer kb_..." }
       }
     }
   }
   ```

Clients that only start local servers, such as Claude Desktop through its configuration file, reach it through [mcp-remote](https://github.com/punkpeye/mcp-remote), which needs Node:

```json
{
  "mcpServers": {
    "kanbranch": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote@0.20.0",
        "https://kanbranch.example.com/api/mcp",
        "--no-oauth",
        "--header",
        "Authorization:${AUTH_HEADER}"
      ],
      "env": { "AUTH_HEADER": "Bearer kb_..." }
    }
  }
}
```

For a KanBranch without HTTPS, add `"--allow-http"` to `args`.

They can also run the MCP server from a clone of [this repository](https://github.com/kanbranch/kanbranch), with Node 22.12 or newer and pnpm. Run `pnpm install` there, then add it with the address and token in its environment:

```sh
claude mcp add kanbranch \
  -e KANBRANCH_URL=https://kanbranch.example.com \
  -e KANBRANCH_TOKEN=kb_... \
  -- pnpm --silent --dir /path/to/kanbranch mcp
```

On Windows, clients that can't start `pnpm` directly take `cmd` as the command, with `/c pnpm` in front of the arguments.

## Use the API

Everything the app does goes through an HTTP API under `/api/v1`, described by an OpenAPI document at `/api/v1/openapi.json`. Each server shows it as an interactive reference at `/api-docs`, where users can try requests with their session or an agent's token. Errors are [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) problems, and those with a `type` of their own, such as `/problems/card-locked`, have a page there that explains them.

## Develop

Development needs Node 22.12 or newer, pnpm and Docker.

```sh
git clone https://github.com/kanbranch/kanbranch.git
cd kanbranch
pnpm install
cp .env.example .env
pnpm db:up        # development PostgreSQL, and Mailpit for emails at http://127.0.0.1:8025
pnpm db:migrate
pnpm db:seed      # optional: a demo board for demo@kanbranch.com / kanbranch-demo
pnpm dev:api      # API on http://127.0.0.1:3000
pnpm dev:web      # web app on http://127.0.0.1:5173
```

If another program holds port 5432, 3000, 1025 or 8025, set `POSTGRES_PORT`, `PORT`, `MAILPIT_SMTP_PORT` or `MAILPIT_WEB_PORT` in `.env` (see `.env.example`).

Before a pull request, `pnpm typecheck`, `pnpm lint` and `pnpm test` must pass. `pnpm test:e2e` runs the end-to-end tests in a real browser, against the development servers, which it starts unless they run; the first time, `pnpm --filter @kanbranch/e2e install-browser` downloads the browser. Each test signs up an `e2e-...@example.com` account in the development database. The code is TypeScript throughout, in pnpm workspaces:

| Package      | What it holds                                                                        |
| ------------ | ------------------------------------------------------------------------------------ |
| `core`       | Domain logic shared by server and browser: the dependency graph, unlock rules, locks |
| `db`         | Drizzle schema and migrations                                                        |
| `api`        | The Hono server, with its OpenAPI document, `openapi.json`                           |
| `api-client` | Typed API client generated from that document                                        |
| `web`        | The React app                                                                        |
| `mcp`        | The MCP server, a client of the API                                                  |
| `notices`    | Build-time notices of the licenses of the packages bundled into the app              |
| `e2e`        | End-to-end tests in a real browser, through Playwright                               |

See [CONTRIBUTING.md](CONTRIBUTING.md) to send a change, and [SECURITY.md](SECURITY.md) to report a vulnerability.

## License

KanBranch is licensed under the [GNU Affero General Public License v3.0](LICENSE). Anyone may use, change and host it, commercially too. Whoever lets people use a changed version over a network must offer them its source code under the same license.

The API client in `packages/api-client` is licensed under the [MIT License](packages/api-client/LICENSE), so it can be built into other software under any license.

To use KanBranch without the AGPL's terms, for example in a product whose changes are kept private, commercial licenses are available: write to [hello@kanbranch.com](mailto:hello@kanbranch.com).

Copyright (C) 2026 Edgar Gracia
