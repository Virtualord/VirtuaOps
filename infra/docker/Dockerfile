# syntax=docker/dockerfile:1.7
#
# One workspace image with an APP switch. The API, worker, MCP and web
# processes share the monorepo install and build output; each Compose service
# selects its entrypoint with the APP build argument. This keeps local/CI
# parity and avoids four near-identical Dockerfiles.
#
# The application packages run TypeScript directly with tsx, which is why the
# runtime stage keeps the workspace install (including dev tooling) instead of
# pruning to a production-only node_modules.

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    HUSKY=0 \
    NEXT_TELEMETRY_DISABLED=1 \
    PRISMA_SKIP_POSTINSTALL_GENERATE=true
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/* \
    && corepack enable \
    && corepack prepare pnpm@12.26.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/mcp-server/package.json ./apps/mcp-server/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY apps/worker/package.json ./apps/worker/package.json
COPY packages/ai/package.json ./packages/ai/package.json
COPY packages/config/package.json ./packages/config/package.json
COPY packages/database/package.json ./packages/database/package.json
COPY packages/observability/package.json ./packages/observability/package.json
COPY packages/queue/package.json ./packages/queue/package.json
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/storage/package.json ./packages/storage/package.json
COPY packages/validation/package.json ./packages/validation/package.json
RUN pnpm install --frozen-lockfile

FROM deps AS build
# Defaults are same-origin relative URLs (single-container deployments behind
# a reverse proxy, e.g. Render). Compose files pass explicit absolute URLs.
ARG NEXT_PUBLIC_API_URL=/api/v1
ARG NEXT_PUBLIC_SOCKET_URL=/
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    NEXT_PUBLIC_SOCKET_URL=${NEXT_PUBLIC_SOCKET_URL}
COPY . .
RUN pnpm db:generate \
    && pnpm --filter @virtuaops/web build

FROM build AS runtime
ENV NODE_ENV=production
ARG APP=api
ENV VIRTUAOPS_APP=${APP}
RUN mkdir -p /app/.data/uploads /app/.data/private /app/node_modules/.cache \
    && chown -R node:node /app/.data /app/apps/web/.next /app/node_modules/.cache
USER node
EXPOSE 3000 4000 4100
CMD ["sh", "-c", "pnpm --filter @virtuaops/${VIRTUAOPS_APP} start"]

# All-in-one single-container deployment (Render free tier): migrations +
# api + worker + web behind Caddy on $PORT. This is the default final stage
# for plain `docker build`; Compose services above pin `target: runtime`.
FROM runtime AS render
USER root
COPY --from=caddy:2-alpine /usr/bin/caddy /usr/local/bin/caddy
COPY infra/render/Caddyfile /etc/caddy/Caddyfile
COPY infra/render/entrypoint.sh /usr/local/bin/virtuaops-entrypoint.sh
RUN chmod +x /usr/local/bin/virtuaops-entrypoint.sh
USER node
ENV XDG_DATA_HOME=/app/.data/caddy \
    XDG_CONFIG_HOME=/app/.data/caddy/config
EXPOSE 10000
CMD ["/usr/local/bin/virtuaops-entrypoint.sh"]
