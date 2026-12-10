# syntax=docker/dockerfile:1

# The production image: the API, bundled into one file, serving the web app's build beside it
# and applying database migrations on startup. See docs/self-hosting.md.

FROM node:24.23.0-slim AS build
RUN npm install --global pnpm@12.26.0
WORKDIR /repo
# Fetching from the lockfile alone keeps this layer cached until dependencies change.
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=kanbranch-pnpm,target=/pnpm-store \
    pnpm fetch --store-dir /pnpm-store
COPY . .
RUN --mount=type=cache,id=kanbranch-pnpm,target=/pnpm-store \
    pnpm install --offline --frozen-lockfile --store-dir /pnpm-store \
      --filter "@kanbranch/api..." --filter "@kanbranch/web..."
RUN pnpm --filter @kanbranch/web build && pnpm --filter @kanbranch/api build

FROM node:24.23.0-alpine
ENV NODE_ENV=production \
    NO_COLOR=1 \
    HOST=0.0.0.0 \
    PORT=3000 \
    WEB_ROOT=/app/web \
    MIGRATIONS_DIR=/app/migrations
WORKDIR /app
# Each build writes third-party-notices.txt beside its bundle; the web app's is served too.
COPY LICENSE ./
COPY --from=build /repo/packages/api/dist/ ./
COPY --from=build /repo/packages/web/dist/ ./web/
COPY --from=build /repo/packages/db/migrations/ ./migrations/
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s \
  CMD wget --quiet --output-document=/dev/null http://127.0.0.1:3000/health || exit 1
CMD ["node", "--enable-source-maps", "server.js"]
