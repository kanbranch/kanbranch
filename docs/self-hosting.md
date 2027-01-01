# Self-hosting KanBranch

KanBranch runs as three containers: one serving the web app and its API, one running PostgreSQL, and one backing it up. A fourth, `app-user`, runs for a moment on every start: it gives KanBranch a database user of its own, which owns KanBranch's database and has no power over the rest of the server. You need Docker with Compose v2.

The web app is static files once built, so the API server serves them itself. That keeps both at one address, which session cookies and the Content-Security-Policy rely on, and always at matching versions.

## Start

```sh
git clone https://github.com/kanbranch/kanbranch.git
cd kanbranch/deploy
cp .env.example .env
```

Fill in `.env`:

- `PUBLIC_URL`: the address people type to open KanBranch, such as `https://kanbranch.example.com`. Sign-in only accepts requests from it.
- `AUTH_SECRET`: signs session cookies. Generate one with `openssl rand -base64 32`.
- `POSTGRES_PASSWORD`: the password of the database's administrator. Generate one with `openssl rand -hex 24`.
- `APP_DATABASE_PASSWORD`: the password KanBranch itself connects with. Make another one the same way, with letters and digits only, since it goes into a URL.

Then start it:

```sh
docker compose up --detach
```

This downloads the latest version's image, for x86-64 and ARM servers. To stay on one version, set `KANBRANCH_VERSION` in `.env`, such as `0.1.0`; [the package page](https://github.com/kanbranch/kanbranch/pkgs/container/kanbranch) lists them. To run the code you cloned instead, such as your own changes, add `--build`: it takes a few minutes.

On every start, KanBranch applies any pending database migrations before it listens. Open `PUBLIC_URL`, create an account, then a workspace and a board.

## Send email

KanBranch emails people a link to confirm their address when they sign up, another when they forget their password, and two when they change their address in their settings: one to the old address to approve the change, then one to the new address to confirm it. A workspace's owners and admins add people by their address: someone who confirmed it joins at once, and anyone else is emailed an invitation, which works for 30 days, and joins once they confirm it. Give it a mail server in `.env`:

- `SMTP_URL`: the server and its login, such as `smtps://user:password@smtp.example.com` (port 465), or `smtp://...:587` for one that starts TLS itself. Encode special characters in the password, such as `@` as `%40`.
- `MAIL_FROM`: who the emails come from, such as `KanBranch <kanbranch@example.com>`. Most providers only send from addresses or domains you verified with them.

A mailbox you already have works, such as Gmail with an app password. Then restart with `docker compose up --detach`.

Without a mail server, each email goes to KanBranch's log instead, in a line with its `to`, `subject` and `text`, so you can pass the link in it on yourself:

```sh
docker compose logs kanbranch | grep "Email not sent"
```

A confirmation link works for a day, in a browser signed in to the account it is for; people ask for a new one in their settings. Someone who finds their address already taken can reset its password, which signs out whoever used it. A reset link works for an hour, once, and signs the account out everywhere.

To say where people can write to you for help, set `SUPPORT_EMAIL` in `.env`, such as `help@example.com`, and restart. The About tab of the settings shows it, and so does the page to reset a password once it sent a link, for people it never reaches. Anyone who can open KanBranch can see it.

## Choose who signs up

Anyone who can open KanBranch can create an account. To take only people you or others invited, set `SIGN_UPS=invited` in `.env` and restart:

- The first account needs no invitation, so create yours right after starting a new server.
- Everyone else signs up through the link in an invitation, with the address it was sent to. Workspace owners and admins with a confirmed email send them from the Members tab. Without a mail server, the link is in the log, as above.
- People who have an account keep it. Invitations sent by versions before this setting have no code in their link: send those again.
- It doesn't cover people who come through your own provider, below: the provider decides who gets in. With one that anyone can have an account at, such as Google, limit the client to your organization.

## Require a confirmed email

People can use KanBranch as soon as they sign up, before they confirm their email. That lets anyone find out whether an address has an account, by signing up with it. On a server open to the public, set `EMAIL_CONFIRMATION=required` in `.env` and restart:

- Signing up answers the same either way. A new address gets a link to confirm it, and one with an account an email saying so.
- People open the link and enter their password to start. Signing in before that sends a new link.
- It needs a [mail server](#send-email): without one, you have to pass on every link from the log, your own first.
- People who never confirmed their email have to the next time they sign in.
- It doesn't cover people who come through your own provider, below.

## Sign in through your own provider

People can also sign in through an OpenID Connect provider, such as Keycloak, authentik, Authelia, Entra ID or Google. Register KanBranch there as a confidential web client with:

- Redirect URL: your `PUBLIC_URL` followed by `/api/auth/callback/oidc`, such as `https://kanbranch.example.com/api/auth/callback/oidc`.
- Scopes: `openid`, `email` and `profile`.
- Client authentication: `client_secret_basic`, if it asks.

Then set in `.env`, and restart:

- `OIDC_ISSUER`: the provider's issuer URL, such as `https://id.example.com/realms/acme`. Its configuration has to be at `/.well-known/openid-configuration` below it.
- `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET`: what the provider gave you.
- `OIDC_NAME`: what the button calls it, as in "Continue with Acme".

Anyone the provider lets in gets an account on their first sign-in, so limit who may use the client there. Signing in with an email and a password keeps working.

An email the provider marks as verified (`email_verified`) counts as confirmed. Others, as from providers that leave the mark out, get the usual link to confirm it. Someone who already has an account with the same email gets into it through the provider only when both KanBranch and the provider have the email confirmed; otherwise anyone could claim someone else's address.

KanBranch knows people by the issuer and their id there. After changing `OIDC_ISSUER`, people get back into their accounts by their confirmed email.

## Put it behind HTTPS

KanBranch listens on `127.0.0.1:3000` on the host, so only a proxy on the same machine can reach it. With Caddy, which also gets the certificate:

```
kanbranch.example.com {
	reverse_proxy 127.0.0.1:3000
}
```

After 5 wrong passwords for one email, wherever they come from, KanBranch asks for a wait before the next try, which grows up to 5 minutes. A browser that signed in to the account before counts apart, so nobody can keep its owner out.

KanBranch also allows each client 3 sign-in attempts in 10 seconds, and reads who the client is from the `X-Forwarded-For` header the proxy sets. Caddy sets it as it is. With nginx, add `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`: without it, every client looks like the proxy, and a few attempts lock everyone out for a while (KanBranch's log says so). If requests pass through another proxy or a CDN first, such as Cloudflare, set `PROXY_HOPS=2` in `.env`, and have your proxy keep the address the CDN adds (Caddy's `trusted_proxies`).

Any proxy works. Boards update live over server-sent events: KanBranch sends `X-Accel-Buffering: no`, which stops nginx from holding them back, and a ping every 15 seconds, so the default read timeouts are fine. Set HSTS in the proxy if the whole site is HTTPS.

KanBranch's Content-Security-Policy only lets pages run its own scripts and load its own files, so a proxy or CDN that injects scripts or styles from elsewhere, such as analytics, is blocked.

To serve plain HTTP on your network instead, change the address in `deploy/compose.yaml` from `127.0.0.1:` to the one to listen on, set `PUBLIC_URL` to match, and set `PROXY_HOPS=0` in `.env`, as clients could otherwise pick the address they sign in from.

## Read the logs

KanBranch logs one line of JSON per request, except health checks, and per error, to standard output:

```json
{
  "time": "2026-12-20T10:00:00.000Z",
  "level": "info",
  "message": "GET /api/v1/workspaces 200",
  "requestId": "0b6e...",
  "method": "GET",
  "path": "/api/v1/workspaces",
  "status": 200,
  "durationMs": 12
}
```

Every line has `time`, `level` (`info`, `warn` or `error`) and `message`. Requests add their `method`, `path` (without the query, and without the token of password reset links), `status` and `durationMs`, until the answer started. An unexpected error logs a line with its `error` (name, message, stack and cause) and the `requestId` of the request it broke, which the request's own line and its `X-Request-Id` response header carry too, so a person can tell you which one failed. A proxy that sets `X-Request-Id` gives its id to KanBranch's lines. Any log collector that reads JSON, such as Loki, Vector or Datadog, takes them as they are; `docker compose logs kanbranch` shows them too.

## Upgrade

[Make a backup](#back-up-and-restore) first: an upgrade may change the database.

```sh
git pull
docker compose pull kanbranch
docker compose up --detach
```

If you set `KANBRANCH_VERSION`, change it first. If you build KanBranch yourself, skip the second command and add `--build` to the third.

If it says that `APP_DATABASE_PASSWORD` is missing, your install is from before KanBranch had a database user of its own. Add it to `.env`, as in [Start](#start), and run the last command again: what is in the database moves to that user by itself. Leave `POSTGRES_PASSWORD` as it is.

## Back up and restore

Everything is in the database, in the `postgres-data` volume. The `backup` service copies it once a day into `deploy/backups`, one file per backup named by its time in UTC, such as `kanbranch-20261223T030000Z.dump`, and deletes backups older than 14 days once a new one is made. Change both in `.env` with `BACKUP_EVERY_HOURS` and `BACKUP_KEEP_DAYS`. `docker compose logs backup` shows each backup, and any that failed, which it tries again every minute.

Backups on the same machine are lost with it, so copy the folder elsewhere too, as root, who owns the files. They hold everything in KanBranch, so keep them private. They don't hold `.env`.

To make a backup right now, such as before an upgrade:

```sh
docker compose run --rm backup now
```

To restore one, into a fresh install or over what is there, put its file in `deploy/backups` and run these. **This replaces everything in the database with what the backup holds:**

```sh
docker compose stop kanbranch backup
docker compose run --rm backup restore kanbranch-20261223T030000Z.dump
docker compose up --detach
```

To go back to an older version of KanBranch, restore a backup made with it, and start that version, with `KANBRANCH_VERSION`, instead of the newer one.

Owners and admins can also download one workspace as a JSON file, from its settings: its boards, cards and history, without accounts or agents' tokens. Anyone who confirmed their email can make a new workspace from such a file, on the same server or another, when creating one, up to 20 an hour. It doesn't replace backups, which hold every workspace and account.

If your proxy limits the size of requests, let it take 20 MB for imports. nginx allows 1 MB unless told: add `client_max_body_size 20m;`.

## Keep deleted cards for longer, or less

People can restore a deleted card from its board's history, and undo deleting a column or a board's own levels, for 30 days. After that, KanBranch erases what they held, and the history only says that they were deleted. Set another number of days, at least 1, with `DELETED_KEEP_DAYS` in `.env`, then restart with `docker compose up --detach`. A lower number erases what is already older within moments of starting. Backups still hold it until they are deleted too.

## Limits

So that no account can wear the server out, what each one makes and asks is limited, far past what normal use takes. To change a limit, set it in `.env`, to 1 or more, and restart:

| Variable                    | Default | Limits                                          |
| --------------------------- | ------- | ----------------------------------------------- |
| `MAX_WORKSPACES_PER_PERSON` | 100     | Workspaces a person owns                        |
| `MAX_BOARDS_PER_WORKSPACE`  | 500     | Boards in a workspace                           |
| `MAX_AGENTS_PER_WORKSPACE`  | 200     | Agents in a workspace                           |
| `MAX_TOKENS_PER_AGENT`      | 50      | Tokens an agent has                             |
| `MAX_TAGS_PER_WORKSPACE`    | 1000    | Tags in a workspace                             |
| `MAX_LEVELS_PER_SCALE`      | 100     | Levels of priority, and of complexity           |
| `MAX_COLUMNS_PER_BOARD`     | 100     | Columns on a board                              |
| `MAX_CARDS_PER_BOARD`       | 10000   | Cards on a board                                |
| `MAX_REQUESTS_PER_MINUTE`   | 1200    | Requests each person or agent makes in a minute |

A lower limit deletes nothing: who is past it only can't add more. Pages load a board's cards all at once, so more than 10,000 make it slow, and arranging them all in the tree may not fit in one request, which holds 1 MB.

## Agents

Agents use boards through the MCP server, with an API token from the Agents window of their workspace. KanBranch serves it over HTTP at `/api/mcp`, through the same proxy as the app, so there is nothing more to set up: agents connect to `https://kanbranch.example.com/api/mcp` and send `Authorization: Bearer <token>`. The [README](../README.md#connect-an-agent) shows how to add it to an agent.

Whoever issues a token sees it, and it keeps working after they leave. The Agents tab shows who issued each one, and removing someone from a workspace, or making them a member, offers to revoke theirs, and to cancel the invitations they sent. Agents can't manage members or other agents, even as admins.

## License

KanBranch is licensed under the [GNU Affero General Public License v3.0](../LICENSE). Running it as it is asks nothing of you. If you change it and let people use your changed version over a network, offer them its source code under the same license. Publish it and set its address as `SOURCE_URL` in `.env`: the sign-in page and the settings then link to it, instead of to [KanBranch's own repository](https://github.com/kanbranch/kanbranch).

The image holds that license in `/app/LICENSE`, and the licenses of the open source packages bundled into it in `/app/third-party-notices.txt` (the server) and `/app/web/third-party-notices.txt` (the web app). KanBranch serves the web app's at `/third-party-notices.txt`.
