# Contributing to KanBranch

Thanks for helping. For anything bigger than a small fix, open an issue first so we can agree on the approach before you spend time on it. Report vulnerabilities in private, as [SECURITY.md](SECURITY.md) says.

## Set up

Follow [Develop](README.md#develop) in the README. Tests for `db` and `api` need the development database (`pnpm db:up`); without `DATABASE_URL` they are skipped.

## Make a change

- Keep changes small: each one should run, be tested, and do one thing.
- Put tests next to the code as `*.test.ts`. What jsdom can't do, such as drag and drop, gets an end-to-end test in `packages/e2e` (`pnpm test:e2e`).
- To change the database, edit `packages/db/src/schema.ts`, run `pnpm db:generate --name <change>` and commit the migration it writes. Don't edit generated migrations.
- After changing API routes or schemas, run `pnpm generate:api` and commit `packages/api/openapi.json` and the regenerated client types.
- Before opening a pull request, check that `pnpm typecheck`, `pnpm lint` and `pnpm test` pass. `pnpm lint:fix` fixes formatting. GitHub runs them on every pull request, with the end-to-end tests and a build of the production image.
- Write commit messages as one line in the [Conventional Commits](https://www.conventionalcommits.org) style, such as `feat(web): add cards from the tree view`.

## Contributor License Agreement

KanBranch is open source under the AGPL, and the maintainer also offers it under commercial licenses, which fund its development. For that to stay possible, contributions come with the rights in the [Contributor License Agreement](CLA.md). You keep the copyright to your work and may use it however you like. You give the maintainer a license to use it in KanBranch under any license, and the maintainer promises that every version with your work stays available as open source.

If you agree to it, add this line to the description of each pull request:

> I have read CLA.md and I agree to it.

A check on the pull request looks for it. Agreeing once covers everything you contribute, but the check only sees the description in front of it.
